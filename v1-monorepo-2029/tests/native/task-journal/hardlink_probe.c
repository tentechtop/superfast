#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#include "task_journal.h"
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/statfs.h>
#include <sys/types.h>
#include <unistd.h>

/* Independent public fixture diagnostic. It cannot repair or reinterpret the
 * earlier native consumer run, and never calls a guard for an absent fixture.
 */
struct stat_observation {
  int attempted;
  int observed;
  int error_number;
  struct stat value;
};
struct probe_case {
  const char *role;
  int link_attempted;
  int link_return;
  int link_error;
  struct stat_observation source;
  struct stat_observation target;
  int actual_hardlink;
  int guard_run;
  tj_code guard_code;
  int whole_output_zero;
  const char *status;
};
static const uint8_t public_payload[] = "PUBLIC_TEST_HARDLINK_SOURCE";
static const char source_name[] = "public-hardlink-probe-source";
static struct probe_case probes[3];
static tj_record output;
static struct stat_observation root_stat;
static struct stat_observation source_initial;
static int root_open_error;
static int source_created;
static int setup_error;
static const char *setup_stage = "open-owned-root";
static uint32_t filesystem_type;
static int filesystem_observed;

static const char *error_code(int error_number) {
  switch (error_number) {
  case 0:
    return "NONE";
  case EPERM:
    return "EPERM";
  case EACCES:
    return "EACCES";
  case EEXIST:
    return "EEXIST";
  case ENOENT:
    return "ENOENT";
  case EXDEV:
    return "EXDEV";
  case EROFS:
    return "EROFS";
  case ENOSPC:
    return "ENOSPC";
  case EMLINK:
    return "EMLINK";
  case EOPNOTSUPP:
    return "EOPNOTSUPP";
  case ENOSYS:
    return "ENOSYS";
  case EINVAL:
    return "EINVAL";
  case EBADF:
    return "EBADF";
  case EIO:
    return "EIO";
  case ENOTDIR:
    return "ENOTDIR";
  case ELOOP:
    return "ELOOP";
  case ENOMEM:
    return "ENOMEM";
  default:
    return "ERRNO_OTHER";
  }
}
static struct stat_observation observe_fd(int fd) {
  struct stat_observation observation;
  int result;
  memset(&observation, 0, sizeof(observation));
  observation.attempted = 1;
  result = fstat(fd, &observation.value);
  observation.error_number = result == 0 ? 0 : errno;
  observation.observed = result == 0;
  return observation;
}
static struct stat_observation observe_target(int dir_fd, const char *name) {
  struct stat_observation observation;
  int result;
  memset(&observation, 0, sizeof(observation));
  observation.attempted = 1;
  result = fstatat(dir_fd, name, &observation.value, AT_SYMLINK_NOFOLLOW);
  observation.error_number = result == 0 ? 0 : errno;
  observation.observed = result == 0;
  return observation;
}
static int all_zero(const void *pointer, size_t length) {
  const uint8_t *bytes = (const uint8_t *)pointer;
  size_t index;
  for (index = 0; index < length; index++)
    if (bytes[index] != 0)
      return 0;
  return 1;
}
static int write_source(int fd) {
  size_t offset = 0;
  while (offset < sizeof(public_payload) - 1) {
    ssize_t count =
        write(fd, public_payload + offset, sizeof(public_payload) - 1 - offset);
    if (count <= 0) {
      setup_error = count < 0 ? errno : EIO;
      return 0;
    }
    offset += (size_t)count;
  }
  return 1;
}
static void filename(const uint8_t id[16], const char *suffix, char name[80]) {
  static const char digits[] = "0123456789abcdef";
  char hex[33];
  size_t index;
  for (index = 0; index < 16; index++) {
    hex[2 * index] = digits[id[index] >> 4];
    hex[2 * index + 1] = digits[id[index] & 15];
  }
  hex[32] = '\0';
  (void)snprintf(name, 80, "task-%s%s", hex, suffix);
}
static void execute_probe(int dir_fd, int source_fd, size_t index) {
  uint8_t id[16] = {0};
  const char *suffixes[3] = {".sft", ".lock", ".pending"};
  char target[80];
  struct probe_case *probe = &probes[index];
  id[0] = 0xb2;
  id[15] = (uint8_t)(index + 1);
  filename(id, suffixes[index], target);
  probe->link_attempted = 1;
  probe->link_return = linkat(dir_fd, source_name, dir_fd, target, 0);
  /* Capture errno before fstat or any other syscall can change it. */
  probe->link_error = probe->link_return == 0 ? 0 : errno;
  probe->source = observe_fd(source_fd);
  probe->target = observe_target(dir_fd, target);
  probe->actual_hardlink =
      probe->link_return == 0 && probe->source.observed &&
      probe->target.observed && S_ISREG(probe->source.value.st_mode) &&
      S_ISREG(probe->target.value.st_mode) &&
      probe->source.value.st_uid == geteuid() &&
      probe->target.value.st_uid == geteuid() &&
      (probe->source.value.st_mode & 0777) == 0600 &&
      (probe->target.value.st_mode & 0777) == 0600 &&
      probe->source.value.st_nlink > 1 && probe->target.value.st_nlink > 1 &&
      probe->source.value.st_dev == probe->target.value.st_dev &&
      probe->source.value.st_ino == probe->target.value.st_ino;
  if (!probe->actual_hardlink) {
    probe->status = "blocked";
    return;
  }
  memset(&output, 0xa5, sizeof(output));
  probe->guard_run = 1;
  if (index == 2) {
    probe->guard_code = tj_compare_and_swap(
        dir_fd, id, 0, 0, public_payload, sizeof(public_payload) - 1, &output);
  } else {
    probe->guard_code = tj_load(dir_fd, id, &output);
  }
  probe->whole_output_zero = all_zero(&output, sizeof(output));
  probe->status =
      probe->guard_code == TJ_FILE_POLICY && probe->whole_output_zero
          ? "passed"
          : "failed";
}
static void print_stat(const struct stat_observation *observation) {
  printf("{\"attempted\":%s,\"observed\":%s,\"errno\":%d,\"errnoCode\":\"%s\",",
         observation->attempted ? "true" : "false",
         observation->observed ? "true" : "false", observation->error_number,
         error_code(observation->error_number));
  if (observation->observed) {
    printf("\"exists\":true,\"uid\":%ju,\"modeOctal\":\"%04jo\",\"nlink\":%ju,"
           "\"regular\":%s}",
           (uintmax_t)observation->value.st_uid,
           (uintmax_t)(observation->value.st_mode & 0777),
           (uintmax_t)observation->value.st_nlink,
           S_ISREG(observation->value.st_mode) ? "true" : "false");
  } else {
    printf("\"exists\":%s}",
           observation->attempted && observation->error_number == ENOENT
               ? "false"
               : "null");
  }
}
static int report(void) {
  size_t index;
  unsigned passed = 0, failed = 0, blocked = 0;
  const char *result;
  for (index = 0; index < 3; index++) {
    if (strcmp(probes[index].status, "passed") == 0)
      passed++;
    else if (strcmp(probes[index].status, "failed") == 0)
      failed++;
    else
      blocked++;
  }
  result = failed != 0 ? "failed" : blocked != 0 ? "blocked" : "passed";
  printf("SUPERFAST_TASK_JOURNAL_HARDLINK_PROBE_RESULT:{\"format\":\"superfast."
         "f8.task-journal-hardlink-probe-result.v1\",\"result\":\"%s\",",
         result);
  printf("\"environment\":{\"pid\":%jd,\"uid\":%ju,\"filesystemObserved\":%s,"
         "\"filesystemTypeHex\":\"%08" PRIx32
         "\",\"rootOpenErrno\":%d,\"rootOpenErrnoCode\":\"%s\",\"rootStat\":",
         (intmax_t)getpid(), (uintmax_t)geteuid(),
         filesystem_observed ? "true" : "false", filesystem_type,
         root_open_error, error_code(root_open_error));
  print_stat(&root_stat);
  printf("},\"sourceSetup\":{\"created\":%s,\"stage\":\"%s\",\"errno\":%d,"
         "\"errnoCode\":\"%s\",\"initialStat\":",
         source_created ? "true" : "false", setup_stage, setup_error,
         error_code(setup_error));
  print_stat(&source_initial);
  printf("},\"counts\":{\"cases\":3,\"passed\":%u,\"failed\":%u,\"blocked\":%u,"
         "\"notRun\":%u},\"cases\":[",
         passed, failed, blocked, blocked);
  for (index = 0; index < 3; index++) {
    const struct probe_case *probe = &probes[index];
    if (index != 0)
      putchar(',');
    printf(
        "{\"role\":\"%s\",\"status\":\"%s\",\"link\":{\"attempted\":%s,"
        "\"returnValue\":%d,\"errno\":%d,\"errnoCode\":\"%s\"},\"sourceStat\":",
        probe->role, probe->status, probe->link_attempted ? "true" : "false",
        probe->link_return, probe->link_error, error_code(probe->link_error));
    print_stat(&probe->source);
    printf(",\"targetStat\":");
    print_stat(&probe->target);
    printf(",\"actualHardlinkConstructed\":%s,\"guard\":{\"status\":\"%s\","
           "\"actualCode\":",
           probe->actual_hardlink ? "true" : "false",
           probe->guard_run ? probe->status : "not_run");
    if (probe->guard_run)
      printf("\"%s\"", tj_code_name(probe->guard_code));
    else
      printf("null");
    printf(",\"expectedCode\":\"FILE_POLICY\",\"wholeOutputZero\":%s}}",
           probe->guard_run ? probe->whole_output_zero ? "true" : "false"
                            : "null");
  }
  printf("],\"flags\":{\"publicTestDataOnly\":true,"
         "\"originalFailureCauseMeasured\":false,\"originalSuiteReplayed\":"
         "false,\"realAppUIDRun\":false,\"fundsAuthorized\":false,"
         "\"professionalReview\":false}}\n");
  return failed != 0 ? 1 : blocked != 0 ? 2 : 0;
}

int main(int argc, char **argv) {
  int dir_fd, source_fd, result;
  size_t index;
  struct statfs filesystem;
  const char *roles[3] = {"regular-record", "persistent-lock", "stale-pending"};
  for (index = 0; index < 3; index++) {
    probes[index].role = roles[index];
    probes[index].status = "blocked";
    probes[index].link_return = -1;
  }
  if (argc != 2) {
    setup_stage = "public-root-argument";
    setup_error = EINVAL;
    return report();
  }
  dir_fd = open(argv[1], O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  root_open_error = dir_fd >= 0 ? 0 : errno;
  if (dir_fd < 0) {
    setup_error = root_open_error;
    return report();
  }
  root_stat = observe_fd(dir_fd);
  if (!root_stat.observed || !S_ISDIR(root_stat.value.st_mode) ||
      root_stat.value.st_uid != geteuid() ||
      (root_stat.value.st_mode & 0777) != 0700) {
    setup_stage = "owned-root-policy";
    setup_error = root_stat.observed ? EACCES : root_stat.error_number;
    (void)close(dir_fd);
    return report();
  }
  result = fstatfs(dir_fd, &filesystem);
  if (result == 0) {
    filesystem_observed = 1;
    filesystem_type = (uint32_t)filesystem.f_type;
  }
  setup_stage = "create-public-source";
  source_fd =
      openat(dir_fd, source_name,
             O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
  setup_error = source_fd >= 0 ? 0 : errno;
  if (source_fd < 0) {
    (void)close(dir_fd);
    return report();
  }
  source_created = 1;
  setup_stage = "set-public-source-mode";
  result = fchmod(source_fd, 0600);
  setup_error = result == 0 ? 0 : errno;
  if (result != 0) {
    (void)close(source_fd);
    (void)close(dir_fd);
    return report();
  }
  setup_stage = "write-public-source";
  if (!write_source(source_fd)) {
    (void)close(source_fd);
    (void)close(dir_fd);
    return report();
  }
  setup_stage = "sync-public-source";
  result = fsync(source_fd);
  setup_error = result == 0 ? 0 : errno;
  if (result != 0) {
    (void)close(source_fd);
    (void)close(dir_fd);
    return report();
  }
  source_initial = observe_fd(source_fd);
  if (!source_initial.observed) {
    setup_error = source_initial.error_number;
    (void)close(source_fd);
    (void)close(dir_fd);
    return report();
  }
  setup_stage = "complete";
  for (index = 0; index < 3; index++)
    execute_probe(dir_fd, source_fd, index);
  (void)close(source_fd);
  (void)close(dir_fd);
  return report();
}
