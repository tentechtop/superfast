#define _GNU_SOURCE 1
#include "task_journal.h"

#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/vfs.h>
#include <unistd.h>

static const uint8_t magic[8] = {'S', 'F', 'T', 'A', 'S', 'K', '0', '1'};

typedef struct {
  char record[48];
  char lock[48];
  char pending[48];
} journal_names;

static int valid_id(const uint8_t id[TJ_ID_BYTES]) {
  unsigned combined = 0;
  size_t i;
  for (i = 0; i < TJ_ID_BYTES; ++i)
    combined |= id[i];
  return combined != 0;
}

static void make_names(const uint8_t id[TJ_ID_BYTES], journal_names *names) {
  static const char hex[] = "0123456789abcdef";
  char stem[37];
  size_t i;
  memcpy(stem, "task-", 5);
  for (i = 0; i < TJ_ID_BYTES; ++i) {
    stem[5 + i * 2] = hex[id[i] >> 4];
    stem[6 + i * 2] = hex[id[i] & 15];
  }
  memcpy(names->record, stem, sizeof(stem));
  memcpy(names->record + sizeof(stem), ".sft", sizeof(".sft"));
  memcpy(names->lock, stem, sizeof(stem));
  memcpy(names->lock + sizeof(stem), ".lock", sizeof(".lock"));
  memcpy(names->pending, stem, sizeof(stem));
  memcpy(names->pending + sizeof(stem), ".pending", sizeof(".pending"));
}

static tj_code directory_policy(int fd) {
  struct stat info;
  struct statfs filesystem;
  uint32_t type;
  if (fstat(fd, &info) != 0 || !S_ISDIR(info.st_mode) ||
      info.st_uid != geteuid() || (info.st_mode & 07777) != 0700)
    return TJ_DIRECTORY_POLICY;
  if (fstatfs(fd, &filesystem) != 0)
    return TJ_IO;
  type = (uint32_t)filesystem.f_type;
  if (type != UINT32_C(0xef53) && type != UINT32_C(0xf2f52010))
    return TJ_UNSUPPORTED_FS;
  return TJ_OK;
}

static int safe_file(const struct stat *info) {
  return S_ISREG(info->st_mode) && info->st_uid == geteuid() &&
         (info->st_mode & 07777) == 0600 && info->st_nlink == 1;
}

static tj_code close_file(int fd, tj_code code) {
  /* Do not retry close after EINTR: a reused descriptor must not be closed. */
  if (close(fd) != 0 && code == TJ_OK)
    return TJ_IO;
  return code;
}

static tj_code open_existing(int dir, const char *name, int access, int *fd,
                             int *present, struct stat *info) {
  struct stat before;
  tj_code code;
  *fd = -1;
  *present = 0;
  if (fstatat(dir, name, &before, AT_SYMLINK_NOFOLLOW) != 0) {
    if (errno == ENOENT)
      return TJ_OK;
    return TJ_IO;
  }
  if (!safe_file(&before))
    return TJ_FILE_POLICY;
  *fd = openat(dir, name, access | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
  if (*fd < 0)
    return errno == ELOOP || errno == EISDIR ? TJ_FILE_POLICY : TJ_IO;
  code = TJ_OK;
  if (fstat(*fd, info) != 0)
    code = TJ_IO;
  else if (!safe_file(info) || info->st_dev != before.st_dev ||
           info->st_ino != before.st_ino)
    code = TJ_FILE_POLICY;
  if (code != TJ_OK) {
    code = close_file(*fd, code);
    *fd = -1;
    return code;
  }
  *present = 1;
  return TJ_OK;
}

static tj_code release_lock(int fd, tj_code code) {
  if (flock(fd, LOCK_UN) != 0 && code == TJ_OK)
    code = TJ_IO;
  return close_file(fd, code);
}

static tj_code acquire_lock(int dir, const char *name, int *result) {
  int fd, present;
  struct stat info;
  tj_code code;
  *result = -1;
  /* Every call opens a new description, including calls made after fork. */
  fd = openat(dir, name,
              O_RDWR | O_CREAT | O_EXCL | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC,
              0600);
  if (fd < 0) {
    if (errno != EEXIST)
      return errno == ELOOP || errno == EISDIR ? TJ_FILE_POLICY : TJ_IO;
    code = open_existing(dir, name, O_RDWR, &fd, &present, &info);
    if (code != TJ_OK)
      return code;
    if (!present)
      return TJ_IO;
  } else {
    /* Only the just-created inode is adjusted; existing files are never fixed.
     */
    code = TJ_OK;
    if (fchmod(fd, 0600) != 0 || fstat(fd, &info) != 0)
      code = TJ_IO;
    else if (!safe_file(&info))
      code = TJ_FILE_POLICY;
    if (code != TJ_OK)
      return close_file(fd, code);
  }
  if (flock(fd, LOCK_EX | LOCK_NB) != 0) {
    code = errno == EWOULDBLOCK || errno == EAGAIN ? TJ_BUSY : TJ_IO;
    return close_file(fd, code);
  }
  /* A prior creator may have exited before sync; created=false proves nothing.
   * Synchronize this persistent inode and its directory while holding its lock.
   */
  if (fsync(fd) != 0 || fsync(dir) != 0)
    return release_lock(fd, TJ_IO);
  *result = fd;
  return TJ_OK;
}

static uint16_t read_u16(const uint8_t *bytes) {
  return (uint16_t)((uint16_t)bytes[0] | ((uint16_t)bytes[1] << 8));
}

static uint32_t read_u32(const uint8_t *bytes) {
  return (uint32_t)bytes[0] | ((uint32_t)bytes[1] << 8) |
         ((uint32_t)bytes[2] << 16) | ((uint32_t)bytes[3] << 24);
}

static uint64_t read_u64(const uint8_t *bytes) {
  uint64_t result = 0;
  size_t i;
  for (i = 0; i < 8; ++i)
    result |= (uint64_t)bytes[i] << (i * 8);
  return result;
}

static void write_u32(uint8_t *bytes, uint32_t value) {
  size_t i;
  for (i = 0; i < 4; ++i)
    bytes[i] = (uint8_t)(value >> (i * 8));
}

static void write_u64(uint8_t *bytes, uint64_t value) {
  size_t i;
  for (i = 0; i < 8; ++i)
    bytes[i] = (uint8_t)(value >> (i * 8));
}

static uint32_t crc_update(uint32_t crc, const uint8_t *bytes, size_t length) {
  size_t i;
  unsigned bit;
  for (i = 0; i < length; ++i) {
    crc ^= bytes[i];
    for (bit = 0; bit < 8; ++bit)
      crc = (crc >> 1) ^ (UINT32_C(0xedb88320) & (0u - (crc & 1u)));
  }
  return crc;
}

static uint32_t record_crc(const uint8_t header[TJ_HEADER_BYTES],
                           const uint8_t *payload, size_t length) {
  uint32_t crc = crc_update(UINT32_C(0xffffffff), header, 40);
  return ~crc_update(crc, payload, length);
}

static tj_code read_exact(int fd, uint8_t *bytes, size_t length) {
  size_t offset = 0;
  while (offset < length) {
    ssize_t count = read(fd, bytes + offset, length - offset);
    if (count < 0)
      return TJ_IO;
    if (count == 0)
      return TJ_TRUNCATED;
    offset += (size_t)count;
  }
  return TJ_OK;
}

static tj_code write_exact(int fd, const uint8_t *bytes, size_t length) {
  size_t offset = 0;
  while (offset < length) {
    ssize_t count = write(fd, bytes + offset, length - offset);
    if (count <= 0)
      return TJ_IO;
    offset += (size_t)count;
  }
  return TJ_OK;
}

static tj_code read_current(int dir, const char *name,
                            const uint8_t id[TJ_ID_BYTES], tj_record *record) {
  int fd, present;
  struct stat info;
  uint8_t header[TJ_HEADER_BYTES], extra;
  uint32_t length;
  uint64_t revision;
  size_t total;
  ssize_t tail;
  tj_code code = open_existing(dir, name, O_RDONLY, &fd, &present, &info);
  if (code != TJ_OK || !present)
    return code;
  if (info.st_size > TJ_HEADER_BYTES + TJ_MAX_PAYLOAD_BYTES) {
    code = TJ_LIMIT_INPUT;
    goto done;
  }
  if (info.st_size < TJ_HEADER_BYTES) {
    code = TJ_TRUNCATED;
    goto done;
  }
  code = read_exact(fd, header, sizeof(header));
  if (code != TJ_OK)
    goto done;
  if (memcmp(header, magic, sizeof(magic)) != 0) {
    code = TJ_MAGIC;
    goto done;
  }
  if (read_u16(header + 8) != 1) {
    code = TJ_VERSION;
    goto done;
  }
  if (read_u16(header + 10) != 0) {
    code = TJ_RESERVED;
    goto done;
  }
  if (memcmp(header + 12, id, TJ_ID_BYTES) != 0) {
    code = TJ_JOURNAL_ID;
    goto done;
  }
  revision = read_u64(header + 28);
  if (revision > TJ_MAX_REVISION) {
    code = TJ_REVISION;
    goto done;
  }
  length = read_u32(header + 36);
  if (length == 0 || length > TJ_MAX_PAYLOAD_BYTES) {
    code = TJ_PAYLOAD_LENGTH;
    goto done;
  }
  total = TJ_HEADER_BYTES + (size_t)length;
  if ((uint64_t)info.st_size < total) {
    code = TJ_TRUNCATED;
    goto done;
  }
  if ((uint64_t)info.st_size > total) {
    code = TJ_TRAILING;
    goto done;
  }
  code = read_exact(fd, record->payload, length);
  if (code != TJ_OK)
    goto done;
  tail = read(fd, &extra, 1);
  if (tail < 0) {
    code = TJ_IO;
    goto done;
  }
  if (tail != 0) {
    code = TJ_TRAILING;
    goto done;
  }
  if (read_u32(header + 40) != record_crc(header, record->payload, length)) {
    code = TJ_CRC;
    goto done;
  }
  record->present = 1;
  record->payload_length = length;
  record->revision = revision;
  /* Reopening a complete record is not a new durable publication ACK. */
  record->durable = 0;
done:
  return close_file(fd, code);
}

static tj_code cleanup_pending(int dir, const char *name) {
  int fd, present;
  struct stat info;
  tj_code code = open_existing(dir, name, O_RDONLY, &fd, &present, &info);
  if (code != TJ_OK || !present)
    return code;
  code = close_file(fd, TJ_OK);
  if (code != TJ_OK)
    return code;
  if (unlinkat(dir, name, 0) != 0)
    return TJ_IO;
  return TJ_OK;
}

static tj_code publish(int dir, const journal_names *names,
                       const uint8_t id[TJ_ID_BYTES], uint64_t revision,
                       const uint8_t *payload, size_t length) {
  int fd;
  struct stat info;
  uint8_t header[TJ_HEADER_BYTES] = {0};
  tj_code code = cleanup_pending(dir, names->pending);
  if (code != TJ_OK)
    return code;
  fd = openat(dir, names->pending,
              O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC,
              0600);
  if (fd < 0)
    return errno == EEXIST || errno == ELOOP || errno == EISDIR ? TJ_FILE_POLICY
                                                                : TJ_IO;
  if (fchmod(fd, 0600) != 0 || fstat(fd, &info) != 0)
    return close_file(fd, TJ_IO);
  if (!safe_file(&info))
    return close_file(fd, TJ_FILE_POLICY);
  memcpy(header, magic, sizeof(magic));
  header[8] = 1;
  memcpy(header + 12, id, TJ_ID_BYTES);
  write_u64(header + 28, revision);
  write_u32(header + 36, (uint32_t)length);
  write_u32(header + 40, record_crc(header, payload, length));
  code = write_exact(fd, header, sizeof(header));
  if (code == TJ_OK)
    code = write_exact(fd, payload, length);
  if (code == TJ_OK && fsync(fd) != 0)
    code = TJ_IO;
  code = close_file(fd, code);
  if (code != TJ_OK)
    return code;
  if (renameat(dir, names->pending, dir, names->record) != 0)
    return TJ_IO;
  if (fsync(dir) != 0)
    return TJ_IO;
  return TJ_OK;
}

tj_code tj_load(int directory_fd, const uint8_t journal_id[TJ_ID_BYTES],
                tj_record *out) {
  uint8_t owned_id[TJ_ID_BYTES];
  journal_names names;
  int lock_fd = -1;
  tj_code code;
  if (out == NULL)
    return TJ_NULL;
  memset(out, 0, sizeof(*out));
  if (journal_id == NULL)
    return TJ_NULL;
  memcpy(owned_id, journal_id, sizeof(owned_id));
  if (!valid_id(owned_id))
    return TJ_JOURNAL_ID;
  code = directory_policy(directory_fd);
  if (code != TJ_OK)
    return code;
  make_names(owned_id, &names);
  code = acquire_lock(directory_fd, names.lock, &lock_fd);
  if (code == TJ_OK) {
    code = read_current(directory_fd, names.record, owned_id, out);
    code = release_lock(lock_fd, code);
  }
  if (code != TJ_OK)
    memset(out, 0, sizeof(*out));
  return code;
}

tj_code tj_compare_and_swap(int directory_fd,
                            const uint8_t journal_id[TJ_ID_BYTES],
                            int expected_present, uint64_t expected_revision,
                            const uint8_t *payload, size_t payload_length,
                            tj_record *out) {
  uint8_t owned_id[TJ_ID_BYTES];
  uint8_t *owned_payload;
  tj_record *current;
  journal_names names;
  uint64_t revision = 0;
  int lock_fd = -1;
  tj_code code;
  if (out == NULL)
    return TJ_NULL;
  memset(out, 0, sizeof(*out));
  if (journal_id == NULL || payload == NULL)
    return TJ_NULL;
  memcpy(owned_id, journal_id, sizeof(owned_id));
  if (!valid_id(owned_id))
    return TJ_JOURNAL_ID;
  if ((expected_present != 0 && expected_present != 1) ||
      expected_revision > TJ_MAX_REVISION)
    return TJ_EXPECTED;
  if (payload_length == 0 || payload_length > TJ_MAX_PAYLOAD_BYTES)
    return TJ_PAYLOAD_LENGTH;
  owned_payload = (uint8_t *)malloc(payload_length);
  current = (tj_record *)calloc(1, sizeof(*current));
  if (owned_payload == NULL || current == NULL) {
    free(owned_payload);
    free(current);
    return TJ_MEMORY;
  }
  /* All caller data is bounded and owned before the first filesystem syscall.
   */
  memcpy(owned_payload, payload, payload_length);
  make_names(owned_id, &names);
  code = directory_policy(directory_fd);
  if (code != TJ_OK)
    goto done;
  code = acquire_lock(directory_fd, names.lock, &lock_fd);
  if (code != TJ_OK)
    goto done;
  code = read_current(directory_fd, names.record, owned_id, current);
  if (code != TJ_OK)
    goto done;
  if (current->present != expected_present ||
      (expected_present && current->revision != expected_revision)) {
    code = TJ_CONFLICT;
    goto done;
  }
  if (current->present) {
    if (current->revision == TJ_MAX_REVISION) {
      code = TJ_REVISION_EXHAUSTED;
      goto done;
    }
    revision = current->revision + 1;
  }
  code = publish(directory_fd, &names, owned_id, revision, owned_payload,
                 payload_length);
done:
  if (lock_fd >= 0)
    code = release_lock(lock_fd, code);
  if (code == TJ_OK) {
    memcpy(out->payload, owned_payload, payload_length);
    out->payload_length = payload_length;
    out->revision = revision;
    out->present = 1;
    out->durable = 1;
  } else {
    memset(out, 0, sizeof(*out));
  }
  free(current);
  free(owned_payload);
  return code;
}

const char *tj_code_name(tj_code code) {
  switch (code) {
  case TJ_OK:
    return "OK";
  case TJ_NULL:
    return "NULL";
  case TJ_JOURNAL_ID:
    return "JOURNAL_ID";
  case TJ_EXPECTED:
    return "EXPECTED";
  case TJ_PAYLOAD_LENGTH:
    return "PAYLOAD_LENGTH";
  case TJ_DIRECTORY_POLICY:
    return "DIRECTORY_POLICY";
  case TJ_UNSUPPORTED_FS:
    return "UNSUPPORTED_FS";
  case TJ_FILE_POLICY:
    return "FILE_POLICY";
  case TJ_BUSY:
    return "BUSY";
  case TJ_IO:
    return "IO";
  case TJ_LIMIT_INPUT:
    return "LIMIT_INPUT";
  case TJ_TRUNCATED:
    return "TRUNCATED";
  case TJ_MAGIC:
    return "MAGIC";
  case TJ_VERSION:
    return "VERSION";
  case TJ_RESERVED:
    return "RESERVED";
  case TJ_REVISION:
    return "REVISION";
  case TJ_TRAILING:
    return "TRAILING";
  case TJ_CRC:
    return "CRC";
  case TJ_CONFLICT:
    return "CONFLICT";
  case TJ_REVISION_EXHAUSTED:
    return "REVISION_EXHAUSTED";
  case TJ_MEMORY:
    return "MEMORY";
  default:
    return "INTERNAL";
  }
}
