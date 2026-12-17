#ifndef SUPERFAST_CUSTODY_DIRECTORY_H
#define SUPERFAST_CUSTODY_DIRECTORY_H
typedef enum { ND_OK=0, ND_POLICY, ND_IO } nd_code;
/* Internal trusted canonical app Context path only, never a caller/JS path.
 * Pins app-data/no_backup/fixed vault child, checks UID/GID and parent sync.
 * Caller always closes all three FDs, including on a failed open. */
nd_code nd_open(const char *context_data_path, int fds[3]);
nd_code nd_close(int fds[3], nd_code code);
#endif
