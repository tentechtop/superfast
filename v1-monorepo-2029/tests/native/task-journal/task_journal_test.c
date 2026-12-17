#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#include "task_journal.h"
#include "task_journal_vectors.h"
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/statfs.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

/* Public test only. Files are fixed synthetic bytes; no secrets or journal JSON
 * authority. The root runner supplies a fresh own-UID 0700 test directory. */
struct observed_case {
  char id[120];
  int passed;
  char actual[32];
  char expected[32];
};
static struct observed_case cases[128];
static size_t case_count;
static size_t passed_count;
static size_t failed_count;
static size_t zero_checks;
static size_t file_facts_run;
static int unsupported_filesystem_run;
static int fork_race_run;
static int fork_busy_observed;
static int kill_after_ack_run;
static uint32_t filesystem_type;
static tj_record output;
static uint8_t read_buffer[TJ_HEADER_BYTES + TJ_MAX_PAYLOAD_BYTES + 1];
static uint8_t too_large[TJ_MAX_PAYLOAD_BYTES + 1];
static const uint8_t payload_a[] = "PUBLIC_TEST_PAYLOAD_A";
static const uint8_t payload_b[] = "PUBLIC_TEST_PAYLOAD_B";
static unsigned next_id = 1;

static int all_zero(const void *pointer, size_t length) {
  const uint8_t *bytes = (const uint8_t *)pointer;
  size_t index;
  for (index = 0; index < length; index++)
    if (bytes[index] != 0)
      return 0;
  return 1;
}
static void observed(const char *id, int ok, const char *actual,
                     const char *expected) {
  struct observed_case *item;
  if (case_count >= sizeof(cases) / sizeof(cases[0])) {
    failed_count++;
    return;
  }
  item = &cases[case_count++];
  (void)snprintf(item->id, sizeof(item->id), "%s", id);
  (void)snprintf(item->actual, sizeof(item->actual), "%s", actual);
  (void)snprintf(item->expected, sizeof(item->expected), "%s", expected);
  item->passed = ok;
  if (ok)
    passed_count++;
  else
    failed_count++;
}
static void boolean_case(const char *id, int condition) {
  observed(id, condition, condition ? "OK" : "PUBLIC_ASSERTION", "OK");
}
static void code_case(const char *id, tj_code actual, tj_code expected,
                      const tj_record *record) {
  int zero = 1;
  if (record != NULL && actual != TJ_OK) {
    zero_checks++;
    zero = all_zero(record, sizeof(*record));
  }
  observed(id, actual == expected && zero, tj_code_name(actual),
           tj_code_name(expected));
}
static void make_id(uint8_t id[16]) {
  memset(id, 0, 16);
  id[0] = 0xa1;
  id[15] = (uint8_t)next_id++;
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
static int write_all(int fd, const void *pointer, size_t length) {
  const uint8_t *bytes = (const uint8_t *)pointer;
  size_t offset = 0;
  unsigned interrupted = 0;
  while (offset < length) {
    ssize_t count = write(fd, bytes + offset, length - offset);
    if (count < 0 && errno == EINTR && interrupted++ < 8)
      continue;
    if (count <= 0)
      return 0;
    offset += (size_t)count;
  }
  return 1;
}
static int read_all(int fd, void *pointer, size_t length) {
  uint8_t *bytes = (uint8_t *)pointer;
  size_t offset = 0;
  unsigned interrupted = 0;
  while (offset < length) {
    ssize_t count = read(fd, bytes + offset, length - offset);
    if (count < 0 && errno == EINTR && interrupted++ < 8)
      continue;
    if (count <= 0)
      return 0;
    offset += (size_t)count;
  }
  return 1;
}
static int publish_fixture(int dir_fd, const char *name, const uint8_t *bytes,
                           size_t length, mode_t mode) {
  int fd = openat(dir_fd, name,
                  O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, mode);
  int ok;
  if (fd < 0)
    return 0;
  ok = fchmod(fd, mode) == 0 && write_all(fd, bytes, length) && fsync(fd) == 0;
  if (close(fd) != 0)
    ok = 0;
  if (ok && fsync(dir_fd) != 0)
    ok = 0;
  return ok;
}
static int file_equal(int dir_fd, const char *name, const uint8_t *expected,
                      size_t length) {
  struct stat st;
  int fd = openat(dir_fd, name, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
  int ok;
  if (fd < 0 || length > sizeof(read_buffer)) {
    if (fd >= 0)
      (void)close(fd);
    return 0;
  }
  ok = fstat(fd, &st) == 0 && st.st_size >= 0 &&
       (uintmax_t)st.st_size == (uintmax_t)length;
  if (ok)
    ok = read_all(fd, read_buffer, length) &&
         memcmp(read_buffer, expected, length) == 0;
  if (close(fd) != 0)
    ok = 0;
  return ok;
}
static int missing(int dir_fd, const char *name) {
  struct stat st;
  return fstatat(dir_fd, name, &st, AT_SYMLINK_NOFOLLOW) != 0 &&
         errno == ENOENT;
}
static int record_equal(const tj_record *record, uint64_t revision,
                        const uint8_t *payload, size_t length, int durable) {
  return record->present == 1 && record->durable == durable &&
         record->revision == revision && record->payload_length == length &&
         memcmp(record->payload, payload, length) == 0;
}
static tj_code load(int dir_fd, const uint8_t id[16]) {
  memset(&output, 0xa5, sizeof(output));
  return tj_load(dir_fd, id, &output);
}
static tj_code cas(int dir_fd, const uint8_t id[16], int present,
                   uint64_t revision, const uint8_t *payload, size_t length) {
  memset(&output, 0xa5, sizeof(output));
  return tj_compare_and_swap(dir_fd, id, present, revision, payload, length,
                             &output);
}

static void independent_file_facts(int dir_fd) {
  size_t index;
  for (index = 0; index < TJ_PUBLIC_FACT_COUNT; index++) {
    file_facts_run++;
    const struct tj_public_fact *fact = &tj_public_facts[index];
    char name[80], label[120];
    tj_code actual;
    filename(fact->journal_id, ".sft", name);
    if (strcmp(fact->expected_code, "OK") == 0 && fact->revision == 0) {
      actual = cas(dir_fd, fact->journal_id, 0, 0, fact->payload,
                   fact->payload_length);
      (void)snprintf(label, sizeof(label), "fixture-cas-%s", fact->id);
      code_case(label, actual, TJ_OK, &output);
      if (actual == TJ_OK) {
        (void)snprintf(label, sizeof(label), "fixture-cas-fullbytes-%s",
                       fact->id);
        boolean_case(
            label,
            record_equal(&output, 0, fact->payload, fact->payload_length, 1) &&
                file_equal(dir_fd, name, fact->file, fact->file_length));
      }
    } else {
      (void)snprintf(label, sizeof(label), "fixture-write-%s", fact->id);
      boolean_case(label, publish_fixture(dir_fd, name, fact->file,
                                          fact->file_length, 0600));
    }
    actual = load(dir_fd, fact->journal_id);
    (void)snprintf(label, sizeof(label), "fixture-load-%s", fact->id);
    if (actual != TJ_OK)
      zero_checks++;
    observed(label,
             strcmp(tj_code_name(actual), fact->expected_code) == 0 &&
                 (actual == TJ_OK
                      ? record_equal(&output, fact->revision, fact->payload,
                                     fact->payload_length, 0)
                      : all_zero(&output, sizeof(output))),
             tj_code_name(actual), fact->expected_code);
    if (strcmp(fact->expected_code, "OK") == 0 &&
        fact->revision == TJ_MAX_REVISION) {
      actual = cas(dir_fd, fact->journal_id, 1, TJ_MAX_REVISION, payload_a,
                   sizeof(payload_a) - 1);
      code_case("revision-max-no-wrap", actual, TJ_REVISION_EXHAUSTED, &output);
      boolean_case("revision-max-file-unchanged",
                   file_equal(dir_fd, name, fact->file, fact->file_length));
    }
  }
}

static void input_guards(int dir_fd) {
  uint8_t id[16], zero_id[16] = {0};
  make_id(id);
  code_case("load-null-id", load(dir_fd, NULL), TJ_NULL, &output);
  code_case("load-zero-id", load(dir_fd, zero_id), TJ_JOURNAL_ID, &output);
  code_case("load-null-output", tj_load(dir_fd, id, NULL), TJ_NULL, NULL);
  code_case("cas-null-id",
            cas(dir_fd, NULL, 0, 0, payload_a, sizeof(payload_a) - 1), TJ_NULL,
            &output);
  code_case("cas-zero-id",
            cas(dir_fd, zero_id, 0, 0, payload_a, sizeof(payload_a) - 1),
            TJ_JOURNAL_ID, &output);
  code_case("cas-null-payload", cas(dir_fd, id, 0, 0, NULL, 1), TJ_NULL,
            &output);
  code_case("cas-zero-payload", cas(dir_fd, id, 0, 0, payload_a, 0),
            TJ_PAYLOAD_LENGTH, &output);
  code_case("cas-over-payload",
            cas(dir_fd, id, 0, 0, too_large, sizeof(too_large)),
            TJ_PAYLOAD_LENGTH, &output);
  code_case("cas-invalid-presence",
            cas(dir_fd, id, 2, 0, payload_a, sizeof(payload_a) - 1),
            TJ_EXPECTED, &output);
  code_case(
      "cas-invalid-revision",
      cas(dir_fd, id, 1, TJ_MAX_REVISION + 1, payload_a, sizeof(payload_a) - 1),
      TJ_EXPECTED, &output);
  code_case("cas-null-output",
            tj_compare_and_swap(dir_fd, id, 0, 0, payload_a,
                                sizeof(payload_a) - 1, NULL),
            TJ_NULL, NULL);
}

static void values_and_cas(int dir_fd, const char *root_path) {
  uint8_t id[16], mutable_payload[sizeof(payload_a) - 1];
  char name[80];
  tj_code actual;
  int reopened;
  make_id(id);
  filename(id, ".sft", name);
  actual = load(dir_fd, id);
  code_case("missing-load", actual, TJ_OK, &output);
  boolean_case("missing-load-whole-zero", all_zero(&output, sizeof(output)));
  memcpy(mutable_payload, payload_a, sizeof(mutable_payload));
  actual = cas(dir_fd, id, 0, 77, mutable_payload, sizeof(mutable_payload));
  code_case("create-absent-ignores-valid-expected-revision", actual, TJ_OK,
            &output);
  boolean_case("create-revision-zero-durable",
               record_equal(&output, 0, payload_a, sizeof(payload_a) - 1, 1));
  mutable_payload[0] ^= 1;
  boolean_case("cas-output-owned-after-input-mutation",
               record_equal(&output, 0, payload_a, sizeof(payload_a) - 1, 1));
  output.payload[0] ^= 1;
  reopened = open(root_path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  boolean_case("reopen-directory", reopened >= 0);
  if (reopened >= 0) {
    actual = load(reopened, id);
    code_case("reopen-load", actual, TJ_OK, &output);
    boolean_case("reopen-owned-fullpayload",
                 record_equal(&output, 0, payload_a, sizeof(payload_a) - 1, 0));
    (void)close(reopened);
  }
  code_case("create-existing-conflict",
            cas(dir_fd, id, 0, 0, payload_b, sizeof(payload_b) - 1),
            TJ_CONFLICT, &output);
  code_case("update-wrong-revision",
            cas(dir_fd, id, 1, 7, payload_b, sizeof(payload_b) - 1),
            TJ_CONFLICT, &output);
  code_case("update-revision-one",
            cas(dir_fd, id, 1, 0, payload_b, sizeof(payload_b) - 1), TJ_OK,
            &output);
  boolean_case("update-durable-fullpayload",
               record_equal(&output, 1, payload_b, sizeof(payload_b) - 1, 1));
  code_case("update-consumed-revision",
            cas(dir_fd, id, 1, 0, payload_a, sizeof(payload_a) - 1),
            TJ_CONFLICT, &output);
  code_case("load-after-conflicts", load(dir_fd, id), TJ_OK, &output);
  boolean_case("conflicts-retain-published-value",
               record_equal(&output, 1, payload_b, sizeof(payload_b) - 1, 0));
}

static void filesystem_guards(int dir_fd) {
  uint8_t id[16];
  char name[80];
  int child_fd;
  struct stat st;
  make_id(id);
  boolean_case("test-mode0755-directory-created",
               mkdirat(dir_fd, "public-mode0755", 0700) == 0);
  child_fd = openat(dir_fd, "public-mode0755",
                    O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  boolean_case("test-mode0755-directory-opened", child_fd >= 0);
  if (child_fd >= 0) {
    boolean_case("test-mode0755-directory-permission-set",
                 fchmod(child_fd, 0755) == 0);
    code_case("nonprivate-directory-refused", load(child_fd, id),
              TJ_DIRECTORY_POLICY, &output);
    (void)close(child_fd);
  }
  make_id(id);
  filename(id, ".sft", name);
  boolean_case(
      "public-wrongmode-file-created",
      publish_fixture(dir_fd, name, payload_a, sizeof(payload_a) - 1, 0644));
  code_case("wrongmode-file-refused", load(dir_fd, id), TJ_FILE_POLICY,
            &output);
  make_id(id);
  filename(id, ".sft", name);
  boolean_case("public-symlink-file-created",
               symlinkat("public-unrelated-target", dir_fd, name) == 0);
  code_case("symlink-file-refused", load(dir_fd, id), TJ_FILE_POLICY, &output);
  boolean_case("symlink-not-replaced",
               fstatat(dir_fd, name, &st, AT_SYMLINK_NOFOLLOW) == 0 &&
                   S_ISLNK(st.st_mode));
  boolean_case("public-hardlink-target-created",
               publish_fixture(dir_fd, "public-hardlink-target", payload_a,
                               sizeof(payload_a) - 1, 0600));
  make_id(id);
  filename(id, ".sft", name);
  boolean_case("public-hardlink-file-created",
               linkat(dir_fd, "public-hardlink-target", dir_fd, name, 0) == 0);
  code_case("hardlink-file-refused", load(dir_fd, id), TJ_FILE_POLICY, &output);
  make_id(id);
  filename(id, ".sft", name);
  boolean_case(
      "oversize-file-created",
      publish_fixture(dir_fd, name, too_large, sizeof(too_large), 0600));
  child_fd = openat(dir_fd, name, O_WRONLY | O_NOFOLLOW | O_CLOEXEC);
  boolean_case("oversize-file-hard-budget-set",
               child_fd >= 0 &&
                   ftruncate(child_fd, (off_t)(TJ_HEADER_BYTES +
                                               TJ_MAX_PAYLOAD_BYTES + 1)) == 0);
  if (child_fd >= 0)
    (void)close(child_fd);
  code_case("file-budget-before-header", load(dir_fd, id), TJ_LIMIT_INPUT,
            &output);
  make_id(id);
  filename(id, ".lock", name);
  boolean_case(
      "wrongmode-lock-created",
      publish_fixture(dir_fd, name, payload_a, sizeof(payload_a) - 1, 0644));
  code_case("wrongmode-lock-refused", load(dir_fd, id), TJ_FILE_POLICY,
            &output);
  make_id(id);
  filename(id, ".lock", name);
  boolean_case("symlink-lock-created",
               symlinkat("public-unrelated-lock-target", dir_fd, name) == 0);
  code_case("symlink-lock-refused", load(dir_fd, id), TJ_FILE_POLICY, &output);
  make_id(id);
  filename(id, ".lock", name);
  boolean_case("hardlink-lock-created",
               linkat(dir_fd, "public-hardlink-target", dir_fd, name, 0) == 0);
  code_case("hardlink-lock-refused", load(dir_fd, id), TJ_FILE_POLICY, &output);
}

static void pending_cases(int dir_fd) {
  uint8_t id[16];
  char pending[80], final[80];
  struct stat st;
  make_id(id);
  filename(id, ".pending", pending);
  filename(id, ".sft", final);
  boolean_case(
      "stale-own-pending-created",
      publish_fixture(dir_fd, pending, payload_a, sizeof(payload_a) - 1, 0600));
  code_case("load-ignores-pending", load(dir_fd, id), TJ_OK, &output);
  boolean_case("pending-is-not-formal-record",
               all_zero(&output, sizeof(output)) && !missing(dir_fd, pending) &&
                   missing(dir_fd, final));
  boolean_case("unrelated-public-file-created",
               publish_fixture(dir_fd, "public-unrelated-file", payload_b,
                               sizeof(payload_b) - 1, 0600));
  code_case("cas-cleans-only-own-stale-pending",
            cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1), TJ_OK,
            &output);
  boolean_case("stale-pending-cleaned-unrelated-retained",
               missing(dir_fd, pending) &&
                   file_equal(dir_fd, "public-unrelated-file", payload_b,
                              sizeof(payload_b) - 1));
  boolean_case(
      "conflict-pending-created",
      publish_fixture(dir_fd, pending, payload_b, sizeof(payload_b) - 1, 0600));
  code_case("conflict-does-not-clean-pending",
            cas(dir_fd, id, 0, 0, payload_b, sizeof(payload_b) - 1),
            TJ_CONFLICT, &output);
  boolean_case("conflict-pending-retained",
               file_equal(dir_fd, pending, payload_b, sizeof(payload_b) - 1));
  make_id(id);
  filename(id, ".pending", pending);
  boolean_case("unsafe-symlink-pending-created",
               symlinkat("public-unrelated-file", dir_fd, pending) == 0);
  code_case("unsafe-symlink-pending-refused",
            cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1),
            TJ_FILE_POLICY, &output);
  boolean_case("unsafe-symlink-pending-retained",
               fstatat(dir_fd, pending, &st, AT_SYMLINK_NOFOLLOW) == 0 &&
                   S_ISLNK(st.st_mode));
  make_id(id);
  filename(id, ".pending", pending);
  boolean_case("unsafe-hardlink-pending-created",
               linkat(dir_fd, "public-hardlink-target", dir_fd, pending, 0) ==
                   0);
  code_case("unsafe-hardlink-pending-refused",
            cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1),
            TJ_FILE_POLICY, &output);
  make_id(id);
  filename(id, ".pending", pending);
  boolean_case(
      "unsafe-mode-pending-created",
      publish_fixture(dir_fd, pending, payload_a, sizeof(payload_a) - 1, 0644));
  code_case("unsafe-mode-pending-refused",
            cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1),
            TJ_FILE_POLICY, &output);
}

struct child_result {
  int code;
  int zero_on_failure;
  int candidate;
  uint64_t revision;
  int durable;
};
static struct child_result child_cas(int dir_fd, const uint8_t id[16],
                                     const uint8_t *payload, size_t length) {
  struct child_result result;
  tj_code code = cas(dir_fd, id, 1, 0, payload, length);
  memset(&result, 0, sizeof(result));
  result.code = (int)code;
  result.zero_on_failure = code == TJ_OK
                               ? record_equal(&output, 1, payload, length, 1)
                               : all_zero(&output, sizeof(output));
  result.revision = output.revision;
  result.durable = output.durable;
  return result;
}
static void two_process_race(int dir_fd) {
  uint8_t id[16];
  int starts[2], results[2], i;
  pid_t children[2];
  struct child_result received[2];
  int statuses[2] = {0, 0};
  int reaped[2] = {0, 0};
  char token = 'P';
  int successes;
  int winner_candidate = -1;
  make_id(id);
  code_case("fork-race-initial-record",
            cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1), TJ_OK,
            &output);
  if (pipe(starts) != 0 || pipe(results) != 0) {
    boolean_case("fork-race-pipes", 0);
    return;
  }
  for (i = 0; i < 2; i++) {
    children[i] = fork();
    if (children[i] == 0) {
      struct child_result result;
      (void)close(starts[1]);
      (void)close(results[0]);
      if (!read_all(starts[0], &token, 1))
        _exit(80);
      result =
          child_cas(dir_fd, id, i == 0 ? payload_a : payload_b,
                    i == 0 ? sizeof(payload_a) - 1 : sizeof(payload_b) - 1);
      result.candidate = i;
      if (!write_all(results[1], &result, sizeof(result)))
        _exit(81);
      _exit(0);
    }
    if (children[i] < 0) {
      boolean_case("fork-race-child-created", 0);
      break;
    }
  }
  (void)close(starts[0]);
  (void)close(results[1]);
  if (i != 2) {
    (void)close(starts[1]);
    (void)close(results[0]);
    if (i == 1) {
      (void)kill(children[0], SIGKILL);
      (void)waitpid(children[0], NULL, 0);
    }
    return;
  }
  fork_race_run = 1;
  boolean_case("fork-race-two-starts", write_all(starts[1], "PP", 2));
  (void)close(starts[1]);
  memset(received, 0, sizeof(received));
  boolean_case("fork-race-read-two-results",
               read_all(results[0], received, sizeof(received)));
  (void)close(results[0]);
  for (i = 0; i < 2; i++)
    reaped[i] = waitpid(children[i], &statuses[i], 0) == children[i];
  boolean_case("fork-race-children-exited",
               reaped[0] && reaped[1] && WIFEXITED(statuses[0]) &&
                   WEXITSTATUS(statuses[0]) == 0 && WIFEXITED(statuses[1]) &&
                   WEXITSTATUS(statuses[1]) == 0);
  successes =
      (received[0].code == (int)TJ_OK) + (received[1].code == (int)TJ_OK);
  boolean_case("fork-race-one-durable-publish",
               successes == 1 && received[0].zero_on_failure &&
                   received[1].zero_on_failure);
  for (i = 0; i < 2; i++) {
    const char *label = i == 0 ? "fork-race-observation-first-arrival"
                               : "fork-race-observation-second-arrival";
    tj_code code = (tj_code)received[i].code;
    if (code == TJ_OK)
      winner_candidate = received[i].candidate;
    if (code == TJ_BUSY)
      fork_busy_observed = 1;
    observed(label,
             code == TJ_OK
                 ? received[i].revision == 1 && received[i].durable == 1
                 : (code == TJ_BUSY || code == TJ_CONFLICT) &&
                       received[i].zero_on_failure,
             tj_code_name(code), "OK_OR_BUSY_OR_CONFLICT_ACTUAL");
  }
  code_case("fork-loser-after-winner-is-conflict",
            cas(dir_fd, id, 1, 0, payload_b, sizeof(payload_b) - 1),
            TJ_CONFLICT, &output);
  code_case("fork-race-final-load", load(dir_fd, id), TJ_OK, &output);
  boolean_case("fork-race-final-one-whole-value",
               (winner_candidate == 0 || winner_candidate == 1) &&
                   record_equal(&output, 1,
                                winner_candidate == 0 ? payload_a : payload_b,
                                winner_candidate == 0 ? sizeof(payload_a) - 1
                                                      : sizeof(payload_b) - 1,
                                0));
}

static void explicit_busy(int dir_fd) {
  uint8_t id[16];
  char name[80];
  int fd;
  make_id(id);
  filename(id, ".lock", name);
  code_case("busy-prime-load", load(dir_fd, id), TJ_OK, &output);
  fd = openat(dir_fd, name, O_RDWR | O_NOFOLLOW | O_CLOEXEC);
  boolean_case("busy-lock-acquired",
               fd >= 0 && flock(fd, LOCK_EX | LOCK_NB) == 0);
  if (fd >= 0) {
    code_case("busy-is-not-conflict",
              cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1), TJ_BUSY,
              &output);
    (void)flock(fd, LOCK_UN);
    (void)close(fd);
    code_case("busy-released-can-create",
              cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1), TJ_OK,
              &output);
  }
}

static int kill_after_durable_ack(int dir_fd, const char *root_path) {
  uint8_t id[16];
  int acknowledgements[2], status = 0, reopened, killed, waited;
  pid_t child;
  struct child_result ack;
  make_id(id);
  code_case("kill-ack-initial-record",
            cas(dir_fd, id, 0, 0, payload_a, sizeof(payload_a) - 1), TJ_OK,
            &output);
  if (pipe(acknowledgements) != 0) {
    boolean_case("kill-ack-pipe", 0);
    return dir_fd;
  }
  child = fork();
  if (child == 0) {
    struct child_result result;
    (void)close(acknowledgements[0]);
    result = child_cas(dir_fd, id, payload_b, sizeof(payload_b) - 1);
    if (!write_all(acknowledgements[1], &result, sizeof(result)))
      _exit(90);
    if (result.code != (int)TJ_OK)
      _exit(91);
    for (;;)
      (void)pause();
  }
  (void)close(acknowledgements[1]);
  boolean_case("kill-ack-child-created", child > 0);
  if (child < 0) {
    (void)close(acknowledgements[0]);
    return dir_fd;
  }
  memset(&ack, 0, sizeof(ack));
  boolean_case("kill-ack-received",
               read_all(acknowledgements[0], &ack, sizeof(ack)));
  (void)close(acknowledgements[0]);
  boolean_case("kill-only-after-durable-ack",
               ack.code == (int)TJ_OK && ack.durable == 1 && ack.revision == 1);
  killed = kill(child, SIGKILL) == 0;
  boolean_case("kill-ack-sigkill-issued", killed);
  waited = waitpid(child, &status, 0) == child && WIFSIGNALED(status) &&
           WTERMSIG(status) == SIGKILL;
  boolean_case("kill-ack-child-signaled", waited);
  kill_after_ack_run = ack.code == (int)TJ_OK && ack.durable == 1 &&
                       ack.revision == 1 && killed && waited;
  boolean_case("kill-ack-old-directory-closed", close(dir_fd) == 0);
  reopened = open(root_path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  boolean_case("kill-ack-reopen", reopened >= 0);
  if (reopened >= 0) {
    code_case("kill-ack-reopen-load", load(reopened, id), TJ_OK, &output);
    boolean_case("kill-ack-retains-full-new-value",
                 record_equal(&output, 1, payload_b, sizeof(payload_b) - 1, 0));
  }
  return reopened;
}

static void report(void) {
  size_t index;
  printf("SUPERFAST_NATIVE_TASK_JOURNAL_RESULT:{\"format\":\"superfast.f8."
         "native-task-journal-result.v1\",\"result\":\"%s\",",
         failed_count == 0 ? "passed" : "failed");
  printf("\"environment\":{\"pid\":%jd,\"uid\":%ju,\"filesystemTypeHex\":\"%"
         "08" PRIx32 "\"},",
         (intmax_t)getpid(), (uintmax_t)geteuid(), filesystem_type);
  printf("\"counts\":{\"cases\":%zu,\"passed\":%zu,\"failed\":%zu,"
         "\"wholeFailureZeroChecks\":%zu,\"independentFileFacts\":%zu},",
         case_count, passed_count, failed_count, zero_checks, file_facts_run);
  printf("\"observations\":{\"twoForkProcessesRun\":%s,\"raceBusyObserved\":%s,"
         "\"sigkillAfterDurableAckRun\":%s,"
         "\"unsupportedFilesystemNegativeRun\":%s},",
         fork_race_run ? "true" : "false",
         fork_busy_observed ? "true" : "false",
         kill_after_ack_run ? "true" : "false",
         unsupported_filesystem_run ? "true" : "false");
  printf("\"flags\":{\"publicTestDataOnly\":true,\"realAppUIDRun\":false,"
         "\"powerLossRun\":false,\"authenticated\":false,\"freshnessProved\":"
         "false,\"financialPayloadValidated\":false,"
         "\"foreignOwnerNegativeRun\":false,"
         "\"ioFaultInjectionRun\":false,\"allCrashCutPointsRun\":false,"
         "\"fundsAuthorized\":false,"
         "\"professionalReview\":false},\"cases\":[");
  for (index = 0; index < case_count; index++) {
    if (index != 0)
      putchar(',');
    printf("{\"id\":\"%s\",\"status\":\"%s\",\"actualCode\":\"%s\","
           "\"expectedCode\":\"%s\"}",
           cases[index].id, cases[index].passed ? "passed" : "failed",
           cases[index].actual, cases[index].expected);
  }
  printf("]}\n");
}

int main(int argc, char **argv) {
  int dir_fd;
  struct stat st;
  struct statfs fs;
  if (argc != 2) {
    boolean_case("public-root-argument", 0);
    report();
    return 1;
  }
  dir_fd = open(argv[1], O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  boolean_case("owned-root-opened", dir_fd >= 0);
  if (dir_fd < 0) {
    report();
    return 1;
  }
  boolean_case("owned-root-uid-and-0700",
               fstat(dir_fd, &st) == 0 && S_ISDIR(st.st_mode) &&
                   st.st_uid == geteuid() && (st.st_mode & 0777) == 0700);
  if (failed_count != 0) {
    (void)close(dir_fd);
    report();
    return 1;
  }
  boolean_case("actual-filesystem-type-read", fstatfs(dir_fd, &fs) == 0);
  if (failed_count != 0) {
    (void)close(dir_fd);
    report();
    return 1;
  }
  filesystem_type = (uint32_t)fs.f_type;
  if (filesystem_type != UINT32_C(0xef53) &&
      filesystem_type != UINT32_C(0xf2f52010)) {
    uint8_t id[16];
    unsupported_filesystem_run = 1;
    make_id(id);
    code_case("unsupported-filesystem-fixed-refusal", load(dir_fd, id),
              TJ_UNSUPPORTED_FS, &output);
    (void)close(dir_fd);
    report();
    return 77;
  }
  input_guards(dir_fd);
  independent_file_facts(dir_fd);
  values_and_cas(dir_fd, argv[1]);
  filesystem_guards(dir_fd);
  pending_cases(dir_fd);
  explicit_busy(dir_fd);
  two_process_race(dir_fd);
  dir_fd = kill_after_durable_ack(dir_fd, argv[1]);
  if (dir_fd >= 0)
    (void)close(dir_fd);
  report();
  return failed_count == 0 ? 0 : 1;
}
