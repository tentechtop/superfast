#define _GNU_SOURCE 1
#include <jni.h>

#include "task_journal.h"

#include <errno.h>
#include <fcntl.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

enum { HOST_PATH_MAX = 4096 };
static const char host_child[] = "superfast-task-journal-v1";
static const char result_descriptor[] =
    "Lcom/superfast/taskjournal/NativeTaskJournal$Result;";

typedef struct {
  jobject codes[TJ_MEMORY + 1];
  jobject memory, internal, ascii, unknown, missing;
  jclass result_class, long_class;
  jmethodID result_constructor, long_value;
} result_refs;

static void clear_exception(JNIEnv *env) {
  if ((*env)->ExceptionCheck(env))
    (*env)->ExceptionClear(env);
}

static jobject fixed_failure(JNIEnv *env, jclass host, jmethodID method,
                             const char *code) {
  jstring text = (*env)->NewStringUTF(env, code);
  jobject result;
  if (text == NULL)
    return NULL;
  result = (*env)->CallStaticObjectMethod(env, host, method, text);
  (*env)->DeleteLocalRef(env, text);
  return result;
}

static int prepare_results(JNIEnv *env, jclass host, result_refs *refs) {
  jmethodID failure;
  jfieldID missing;
  int code;
  memset(refs, 0, sizeof(*refs));
  if ((*env)->EnsureLocalCapacity(env, 64) != JNI_OK)
    return 0;
  failure = (*env)->GetStaticMethodID(
      env, host, "failure",
      "(Ljava/lang/String;)Lcom/superfast/taskjournal/NativeTaskJournal$Result;");
  if (failure == NULL)
    return 0;
  refs->memory = fixed_failure(env, host, failure, "MEMORY");
  refs->internal = fixed_failure(env, host, failure, "INTERNAL");
  refs->ascii = fixed_failure(env, host, failure, "PAYLOAD_ASCII");
  refs->unknown = fixed_failure(env, host, failure, "WRITE_UNKNOWN");
  if (refs->memory == NULL || refs->internal == NULL || refs->ascii == NULL ||
      refs->unknown == NULL || (*env)->ExceptionCheck(env))
    return 0;
  for (code = TJ_NULL; code <= TJ_MEMORY; ++code) {
    refs->codes[code] =
        fixed_failure(env, host, failure, tj_code_name((tj_code)code));
    if (refs->codes[code] == NULL || (*env)->ExceptionCheck(env))
      return 0;
  }
  missing = (*env)->GetStaticFieldID(env, host, "MISSING", result_descriptor);
  if (missing == NULL)
    return 0;
  refs->missing = (*env)->GetStaticObjectField(env, host, missing);
  refs->result_class = (*env)->FindClass(
      env, "com/superfast/taskjournal/NativeTaskJournal$Result");
  refs->long_class = (*env)->FindClass(env, "java/lang/Long");
  if (refs->missing == NULL || refs->result_class == NULL ||
      refs->long_class == NULL || (*env)->ExceptionCheck(env))
    return 0;
  refs->result_constructor = (*env)->GetMethodID(
      env, refs->result_class, "<init>",
      "(ZLjava/lang/Long;Ljava/lang/String;ZLjava/lang/String;)V");
  refs->long_value = (*env)->GetStaticMethodID(
      env, refs->long_class, "valueOf", "(J)Ljava/lang/Long;");
  return refs->result_constructor != NULL && refs->long_value != NULL &&
         !(*env)->ExceptionCheck(env);
}

static int hex_value(jchar c) {
  if (c >= '0' && c <= '9')
    return (int)(c - '0');
  if (c >= 'a' && c <= 'f')
    return (int)(c - 'a') + 10;
  return -1;
}

static tj_code copy_id(JNIEnv *env, jstring source, uint8_t id[TJ_ID_BYTES]) {
  const jchar *chars;
  size_t i;
  unsigned combined = 0;
  tj_code code = TJ_OK;
  if (source == NULL || (*env)->GetStringLength(env, source) != 32)
    return TJ_JOURNAL_ID;
  chars = (*env)->GetStringChars(env, source, NULL);
  if (chars == NULL) {
    clear_exception(env);
    return TJ_MEMORY;
  }
  for (i = 0; i < TJ_ID_BYTES; ++i) {
    int high = hex_value(chars[2 * i]);
    int low = hex_value(chars[2 * i + 1]);
    if (high < 0 || low < 0) {
      code = TJ_JOURNAL_ID;
      break;
    }
    id[i] = (uint8_t)((high << 4) | low);
    combined |= id[i];
  }
  (*env)->ReleaseStringChars(env, source, chars);
  return code == TJ_OK && combined == 0 ? TJ_JOURNAL_ID : code;
}

static tj_code copy_ascii(JNIEnv *env, jstring source, size_t maximum,
                          char **owned, size_t *length, int path) {
  const jchar *chars;
  char *copy;
  jsize size, i;
  tj_code invalid = path ? TJ_DIRECTORY_POLICY : TJ_PAYLOAD_LENGTH;
  *owned = NULL;
  *length = 0;
  if (source == NULL)
    return invalid;
  size = (*env)->GetStringLength(env, source);
  if (size <= 0 || (size_t)size > maximum)
    return invalid;
  copy = (char *)malloc((size_t)size + 1);
  if (copy == NULL)
    return TJ_MEMORY;
  chars = (*env)->GetStringChars(env, source, NULL);
  if (chars == NULL) {
    clear_exception(env);
    free(copy);
    return TJ_MEMORY;
  }
  for (i = 0; i < size; ++i) {
    if (chars[i] < 0x20 || chars[i] > 0x7e) {
      (*env)->ReleaseStringChars(env, source, chars);
      free(copy);
      return path ? TJ_DIRECTORY_POLICY : TJ_NULL;
    }
    copy[i] = (char)chars[i];
  }
  (*env)->ReleaseStringChars(env, source, chars);
  copy[size] = '\0';
  *owned = copy;
  *length = (size_t)size;
  return TJ_OK;
}

static tj_code close_owned(int *fd, tj_code code) {
  int closing = *fd;
  *fd = -1;
  if (closing >= 0 && close(closing) != 0 && code == TJ_OK)
    return TJ_IO;
  return code;
}

static tj_code open_error(void) {
  return errno == EINTR || errno == EMFILE || errno == ENFILE || errno == ENOMEM
             ? TJ_IO
             : TJ_DIRECTORY_POLICY;
}

static tj_code open_data_directory(char *owned_path, int *result) {
  int current = -1;
  char *component, *slash;
  struct stat info;
  tj_code code = TJ_OK;
  size_t size = strlen(owned_path);
  *result = -1;
  if (size < 2 || owned_path[0] != '/' || owned_path[size - 1] == '/')
    return TJ_DIRECTORY_POLICY;
  current = open("/", O_PATH | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  if (current < 0)
    return open_error();
  component = owned_path + 1;
  for (;;) {
    int next;
    int flags;
    slash = strchr(component, '/');
    if (slash != NULL)
      *slash = '\0';
    if (*component == '\0' || strcmp(component, ".") == 0 ||
        strcmp(component, "..") == 0) {
      code = TJ_DIRECTORY_POLICY;
      break;
    }
    flags = (slash != NULL ? O_PATH : O_RDONLY) | O_DIRECTORY | O_NOFOLLOW |
            O_CLOEXEC;
    next = openat(current, component, flags);
    if (next < 0) {
      code = open_error();
      break;
    }
    code = close_owned(&current, TJ_OK);
    if (code != TJ_OK) {
      code = close_owned(&next, code);
      break;
    }
    current = next;
    if (fstat(current, &info) != 0) {
      code = TJ_IO;
      break;
    }
    if (!S_ISDIR(info.st_mode)) {
      code = TJ_DIRECTORY_POLICY;
      break;
    }
    if (slash == NULL)
      break;
    component = slash + 1;
  }
  if (code != TJ_OK)
    return close_owned(&current, code);
  *result = current;
  return TJ_OK;
}

static tj_code parent_policy(int fd) {
  struct stat info;
  if (fstat(fd, &info) != 0)
    return TJ_IO;
  if (!S_ISDIR(info.st_mode) || info.st_uid != geteuid() ||
      info.st_gid != getegid() || (info.st_mode & 0002) != 0)
    return TJ_DIRECTORY_POLICY;
  return TJ_OK;
}

static int same_inode(const struct stat *a, const struct stat *b) {
  return a->st_dev == b->st_dev && a->st_ino == b->st_ino;
}

static tj_code open_host_directories(char *owned_path, int dirs[3]) {
  struct stat created, pinned, named;
  int was_created = 0;
  tj_code code = open_data_directory(owned_path, &dirs[0]);
  if (code != TJ_OK)
    return code;
  code = parent_policy(dirs[0]);
  if (code != TJ_OK)
    return code;
  dirs[1] = openat(dirs[0], "no_backup",
                   O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  if (dirs[1] < 0)
    return open_error();
  code = parent_policy(dirs[1]);
  if (code != TJ_OK)
    return code;
  if (mkdirat(dirs[1], host_child, 0700) == 0) {
    was_created = 1;
    if (fstatat(dirs[1], host_child, &created, AT_SYMLINK_NOFOLLOW) != 0)
      return TJ_IO;
    if (!S_ISDIR(created.st_mode) || created.st_uid != geteuid() ||
        (created.st_mode & 07777 & ~0700) != 0)
      return TJ_DIRECTORY_POLICY;
  } else if (errno != EEXIST) {
    return open_error();
  }
  dirs[2] = openat(dirs[1], host_child,
                   O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  if (dirs[2] < 0)
    return open_error();
  if (fstat(dirs[2], &pinned) != 0)
    return TJ_IO;
  if (!S_ISDIR(pinned.st_mode) || pinned.st_uid != geteuid())
    return TJ_DIRECTORY_POLICY;
  if (was_created) {
    if (!same_inode(&created, &pinned))
      return TJ_DIRECTORY_POLICY;
    if (fchmod(dirs[2], 0700) != 0)
      return TJ_IO;
    if (fstat(dirs[2], &pinned) != 0)
      return TJ_IO;
  }
  if ((pinned.st_mode & 07777) != 0700)
    return TJ_DIRECTORY_POLICY;
  if (fstatat(dirs[1], host_child, &named, AT_SYMLINK_NOFOLLOW) != 0)
    return TJ_IO;
  if (!S_ISDIR(named.st_mode) || !same_inode(&named, &pinned))
    return TJ_DIRECTORY_POLICY;
  /* Cover both directory entries even if a previous creator died before sync.
   * The unchanged C core will synchronize child/lock/record subsequently. */
  if (fsync(dirs[0]) != 0 || fsync(dirs[1]) != 0)
    return TJ_IO;
  return TJ_OK;
}

static int valid_record(const tj_record *record, int write,
                        uint64_t expected_revision, int expected_present,
                        const char *payload, size_t length) {
  size_t i;
  if (!record->present)
    return !write && record->present == 0 && record->durable == 0 &&
           record->revision == 0 && record->payload_length == 0;
  if (record->present != 1 || record->durable != (write ? 1 : 0) ||
      record->revision > TJ_MAX_REVISION || record->payload_length == 0 ||
      record->payload_length > TJ_MAX_PAYLOAD_BYTES)
    return 0;
  for (i = 0; i < record->payload_length; ++i)
    if (record->payload[i] < 0x20 || record->payload[i] > 0x7e)
      return 0;
  if (write && (record->revision != (expected_present ? expected_revision + 1 : 0) ||
                record->payload_length != length ||
                memcmp(record->payload, payload, length) != 0))
    return 0;
  return 1;
}

static jobject owned_record(JNIEnv *env, const result_refs *refs,
                             uint64_t revision, jstring payload, int durable) {
  jobject value = (*env)->CallStaticObjectMethod(
      env, refs->long_class, refs->long_value, (jlong)revision);
  if (value == NULL || (*env)->ExceptionCheck(env))
    return NULL;
  return (*env)->NewObject(env, refs->result_class, refs->result_constructor,
                           JNI_TRUE, value, payload,
                           durable ? JNI_TRUE : JNI_FALSE, NULL);
}

static jobject operate(JNIEnv *env, jclass host, jstring directory, jstring id,
                        int write, jboolean expected_present,
                        jlong expected_revision, jstring payload) {
  result_refs refs;
  uint8_t owned_id[TJ_ID_BYTES] = {0};
  char *owned_path = NULL, *owned_payload = NULL, *load_output = NULL;
  size_t path_length = 0, payload_length = 0;
  tj_record *record = NULL;
  tj_code code = TJ_OK;
  int dirs[3] = {-1, -1, -1};
  int operation_attempted = 0, success_before_close = 0;
  jobject result = NULL, prepared_success = NULL;
  jstring prepared_payload = NULL;
  if (!prepare_results(env, host, &refs)) {
    clear_exception(env);
    return refs.memory; /* Java treats unavailable/null output as fixed failure. */
  }
  code = copy_id(env, id, owned_id);
  if (code != TJ_OK)
    goto done;
  if (write && ((expected_present != JNI_FALSE && expected_present != JNI_TRUE) ||
                expected_revision < 0 ||
                (uint64_t)expected_revision > TJ_MAX_REVISION)) {
    code = TJ_EXPECTED;
    goto done;
  }
  if (write) {
    code = copy_ascii(env, payload, TJ_MAX_PAYLOAD_BYTES, &owned_payload,
                      &payload_length, 0);
    if (code == TJ_NULL) {
      result = refs.ascii;
      goto done;
    }
    if (code != TJ_OK)
      goto done;
  }
  code = copy_ascii(env, directory, HOST_PATH_MAX, &owned_path, &path_length, 1);
  if (code != TJ_OK)
    goto done;
  (void)path_length;
  record = (tj_record *)malloc(sizeof(*record));
  if (record == NULL) {
    code = TJ_MEMORY;
    goto done;
  }
  memset(record, 0, sizeof(*record));
  if (write) {
    prepared_payload = (*env)->NewStringUTF(env, owned_payload);
    if (prepared_payload != NULL && !(*env)->ExceptionCheck(env))
      prepared_success = owned_record(
          env, &refs, expected_present ? (uint64_t)expected_revision + 1 : 0,
          prepared_payload, 1);
    if (prepared_success == NULL || (*env)->ExceptionCheck(env)) {
      clear_exception(env);
      code = TJ_MEMORY;
      goto done;
    }
  } else {
    load_output = (char *)malloc(TJ_MAX_PAYLOAD_BYTES + 1);
    if (load_output == NULL) {
      code = TJ_MEMORY;
      goto done;
    }
  }
  /* All borrowed JNI chars have been released, and all input/output native
   * buffers plus CAS Java output objects are owned before the first file IO. */
  code = open_host_directories(owned_path, dirs);
  if (code != TJ_OK)
    goto done;
  operation_attempted = 1;
  if (write)
    code = tj_compare_and_swap(dirs[2], owned_id, expected_present ? 1 : 0,
                               (uint64_t)expected_revision,
                               (const uint8_t *)owned_payload, payload_length,
                               record);
  else
    code = tj_load(dirs[2], owned_id, record);
  success_before_close = code == TJ_OK;
  if (code == TJ_OK && !valid_record(record, write, (uint64_t)expected_revision,
                                     expected_present ? 1 : 0, owned_payload,
                                     payload_length)) {
    result = write ? refs.unknown : refs.internal;
    code = TJ_NULL; /* Preserve the chosen fixed zero-record host failure. */
  }
done:
  code = close_owned(&dirs[2], code);
  code = close_owned(&dirs[1], code);
  code = close_owned(&dirs[0], code);
  if (result == NULL) {
    if (code != TJ_OK) {
      result = write && operation_attempted && success_before_close
                   ? refs.unknown
                   : refs.codes[code];
    } else if (write) {
      result = prepared_success;
    } else if (!record->present) {
      result = refs.missing;
    } else {
      jstring output;
      memcpy(load_output, record->payload, record->payload_length);
      load_output[record->payload_length] = '\0';
      output = (*env)->NewStringUTF(env, load_output);
      if (output != NULL && !(*env)->ExceptionCheck(env))
        result = owned_record(env, &refs, record->revision, output, 0);
      if (result == NULL || (*env)->ExceptionCheck(env)) {
        clear_exception(env);
        result = refs.memory;
      }
    }
  }
  if (record != NULL) {
    memset(record, 0, sizeof(*record));
    free(record);
  }
  free(load_output);
  free(owned_payload);
  free(owned_path);
  return result;
}

JNIEXPORT jobject JNICALL
Java_com_superfast_taskjournal_NativeTaskJournal_nativeLoad(
    JNIEnv *env, jclass host, jstring directory, jstring id) {
  return operate(env, host, directory, id, 0, JNI_FALSE, 0, NULL);
}

JNIEXPORT jobject JNICALL
Java_com_superfast_taskjournal_NativeTaskJournal_nativeCompareAndSwap(
    JNIEnv *env, jclass host, jstring directory, jstring id,
    jboolean expected_present, jlong expected_revision, jstring payload) {
  return operate(env, host, directory, id, 1, expected_present,
                 expected_revision, payload);
}
