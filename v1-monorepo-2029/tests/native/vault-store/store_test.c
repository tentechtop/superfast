#define _GNU_SOURCE 1
#include "vault_store.h"
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

static int assertions, groups, fail_sync;
int __real_fsync(int fd);
int __wrap_fsync(int fd) {
  if (fail_sync > 0 && --fail_sync == 0) { errno = EIO; return -1; }
  return __real_fsync(fd);
}
#define CHECK(x) do { ++assertions; if (!(x)) { fprintf(stderr, "CHECK_FAILED_LINE_%d\n", __LINE__); exit(1); } } while (0)
static vault_blob container(unsigned n, uint8_t id[16]) {
  vault_metadata metadata;
  vault_blob result;
  uint8_t bytes[48];
  memset(&metadata, 0, sizeof(metadata));
  memset(bytes, 37, sizeof(bytes));
  memset(id, 0, 16); id[0] = 77; id[15] = (uint8_t)n;
  metadata.container_version = 1; metadata.local_aead_suite = 1;
  memcpy(metadata.wallet_id, id, 16); metadata.profile_digest[0] = 1;
  metadata.public_key[0] = 4;
  CHECK(vault_encode(&metadata, bytes, sizeof(bytes), vault_default_limits(), &result) == VAULT_OK);
  return result;
}
static void zero(const vs_result *out) { vs_result expected; memset(&expected, 0, sizeof(expected)); CHECK(memcmp(out, &expected, sizeof(expected)) == 0); }
static void equal(const vs_result *out, const vault_blob *blob, int durable) {
  CHECK(out->present == 1 && out->durable == durable);
  CHECK(out->blob.length == blob->length);
  CHECK(memcmp(out->blob.bytes, blob->bytes, blob->length) == 0);
}
static vault_store *open_store(int dir) { vault_store *store = NULL; CHECK(vs_open(dir, &store) == VS_OK && store != NULL); return store; }
static void filename(const uint8_t id[16], char name[48]) {
  static const char hex[] = "0123456789abcdef";
  size_t i;
  memcpy(name, "task-", 5);
  for (i = 0; i < 16; ++i) { name[5+2*i] = hex[id[i] >> 4]; name[6+2*i] = hex[id[i] & 15]; }
  memcpy(name+37, ".sft", 5);
}
int main(void) {
  char directory[] = "/data/local/tmp/superfast-vault-store-XXXXXX";
  int dir;
  uint8_t id[16], other[16];
  vault_blob blob, original;
  vault_store *store;
  vs_result out;
  CHECK(mkdtemp(directory) != NULL);
  CHECK(chmod(directory, 0700) == 0);
  dir = open(directory, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
  CHECK(dir >= 0);
  blob = container(1, id); original = blob; store = open_store(dir);
  CHECK(vs_load(store, id, &out) == VS_OK); zero(&out);
  CHECK(vs_create(store, id, blob.bytes, blob.length, &out) == VS_OK); equal(&out, &blob, 1);
  CHECK(vs_create(store, id, blob.bytes, blob.length, &out) == VS_CONFLICT); zero(&out);
  memset(blob.bytes, 0, sizeof(blob.bytes));
  memset(&out, 99, sizeof(out));
  CHECK(vs_load(store, id, &out) == VS_OK); equal(&out, &original, 0);
  memset(out.blob.bytes, 99, sizeof(out.blob.bytes)); vs_close(store);
  store = open_store(dir); CHECK(vs_load(store, id, &out) == VS_OK); equal(&out, &original, 0);
  ++groups;

  blob = container(2, other);
  CHECK(vs_create(store, id, blob.bytes, blob.length, &out) == VS_ID); zero(&out);
  blob.bytes[0] ^= 1;
  CHECK(vs_create(store, other, blob.bytes, blob.length, &out) == VS_CONTAINER); zero(&out);
  CHECK(vs_load(store, other, &out) == VS_OK); zero(&out);
  CHECK(vs_create(store, other, blob.bytes, sizeof(blob.bytes)+1, &out) == VS_CONTAINER); zero(&out);
  CHECK(vs_create(store, NULL, blob.bytes, blob.length, &out) == VS_NULL); zero(&out);
  vs_close(store); ++groups;

  /* Complete valid outer record, invalid inner container: new wrapper must reparse. */
  {
    tj_record *record = calloc(1, sizeof(*record));
    CHECK(record != NULL);
    blob = container(3, id); blob.bytes[0] ^= 1;
    CHECK(tj_compare_and_swap(dir, id, 0, 0, blob.bytes, blob.length, record) == TJ_OK);
    free(record); store = open_store(dir);
    CHECK(vs_load(store, id, &out) == VS_CORRUPT); zero(&out);
    CHECK(vs_load(store, other, &out) == VS_STOPPED); zero(&out);
    vs_close(store); ++groups;
  }
  /* Updates are deliberately unsupported even if both encodings are well formed. */
  {
    tj_record *record = calloc(1, sizeof(*record)); CHECK(record != NULL);
    blob = container(4, id);
    CHECK(tj_compare_and_swap(dir, id, 0, 0, blob.bytes, blob.length, record) == TJ_OK);
    CHECK(tj_compare_and_swap(dir, id, 1, 0, blob.bytes, blob.length, record) == TJ_OK);
    free(record); store = open_store(dir);
    CHECK(vs_load(store, id, &out) == VS_CORRUPT); zero(&out); vs_close(store); ++groups;
  }
  {
    int file; char name[48]; uint8_t bad = 0;
    blob = container(5, id); store = open_store(dir);
    CHECK(vs_create(store, id, blob.bytes, blob.length, &out) == VS_OK);
    filename(id, name); file = openat(dir, name, O_WRONLY); CHECK(file >= 0);
    CHECK(pwrite(file, &bad, 1, TJ_HEADER_BYTES + 12) == 1); CHECK(close(file) == 0);
    CHECK(vs_load(store, id, &out) == VS_STORAGE); zero(&out);
    CHECK(vs_load(store, id, &out) == VS_STOPPED); zero(&out); vs_close(store); ++groups;
  }
  /* Fourth fsync is the directory sync after rename, not a pretend disk commit. */
  {
    blob = container(6, id); store = open_store(dir); fail_sync = 4;
    CHECK(vs_create(store, id, blob.bytes, blob.length, &out) == VS_WRITE_UNKNOWN); zero(&out);
    CHECK(fail_sync == 0);
    CHECK(vs_create(store, id, blob.bytes, blob.length, &out) == VS_STOPPED); zero(&out);
    CHECK(vs_load(store, id, &out) == VS_STOPPED); zero(&out); vs_close(store);
    store = open_store(dir); CHECK(vs_load(store, id, &out) == VS_OK); equal(&out, &blob, 0);
    vs_close(store); ++groups;
  }
  {
    pid_t children[2]; int status, i, winners = 0;
    blob = container(7, id);
    for (i = 0; i < 2; ++i) {
      children[i] = fork(); CHECK(children[i] >= 0);
      if (children[i] == 0) {
        vs_code result; vault_store *child = open_store(dir);
        result = vs_create(child, id, blob.bytes, blob.length, &out); vs_close(child);
        _exit(result == VS_OK ? 0 : result == VS_CONFLICT ? 2 : result == VS_BUSY ? 3 : 4);
      }
    }
    for (i = 0; i < 2; ++i) {
      CHECK(waitpid(children[i], &status, 0) == children[i] && WIFEXITED(status));
      if (WEXITSTATUS(status) == 0) ++winners;
      else CHECK(WEXITSTATUS(status) == 2 || WEXITSTATUS(status) == 3);
    }
    CHECK(winners == 1); store = open_store(dir);
    CHECK(vs_load(store, id, &out) == VS_OK); equal(&out, &blob, 0); vs_close(store); ++groups;
  }
  {
    int channel[2], status; pid_t child; char ack;
    blob = container(8, id); CHECK(pipe(channel) == 0); child = fork(); CHECK(child >= 0);
    if (child == 0) {
      vault_store *child_store = open_store(dir); close(channel[0]);
      if (vs_create(child_store, id, blob.bytes, blob.length, &out) != VS_OK || !out.durable) _exit(5);
      if (write(channel[1], "A", 1) != 1) _exit(6);
      for (;;) pause();
    }
    close(channel[1]); CHECK(read(channel[0], &ack, 1) == 1 && ack == 'A'); close(channel[0]);
    CHECK(kill(child, SIGKILL) == 0); CHECK(waitpid(child, &status, 0) == child);
    CHECK(WIFSIGNALED(status) && WTERMSIG(status) == SIGKILL);
    store = open_store(dir); CHECK(vs_load(store, id, &out) == VS_OK); equal(&out, &blob, 0);
    vs_close(store); ++groups;
  }
  {
    vault_store *bad = (vault_store *)1;
    CHECK(vs_open(-1, &bad) == VS_DIRECTORY && bad == NULL);
    CHECK(vs_load(NULL, id, &out) == VS_NULL); zero(&out);
    memset(other, 0, 16); store = open_store(dir);
    CHECK(vs_load(store, other, &out) == VS_ID); zero(&out); vs_close(store); ++groups;
  }
  CHECK(close(dir) == 0);
  printf("SUPERFAST_VAULT_STORE_RESULT:{\"groups\":%d,\"assertions\":%d,\"uid\":%d,\"parentPid\":%d,\"directory\":\"%s\",\"syntheticOnly\":true,\"fundsAuthorized\":false}\n", groups, assertions, (int)geteuid(), (int)getpid(), directory);
  return 0;
}
