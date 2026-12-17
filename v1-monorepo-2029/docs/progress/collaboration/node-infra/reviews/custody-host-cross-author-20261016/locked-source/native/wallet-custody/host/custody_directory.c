#define _GNU_SOURCE 1
#include "custody_directory.h"
#include <errno.h>
#include <fcntl.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static const char child[] = "superfast-wallet-vault-v1";
static nd_code close_one(int *fd, nd_code code) {
  int owned = *fd; *fd = -1;
  if (owned >= 0 && close(owned) != 0 && code == ND_OK) code = ND_IO;
  return code;
}
nd_code nd_close(int fds[3], nd_code code) {
  for (int i=2;i>=0;--i) code=close_one(&fds[i],code);
  return code;
}
static int parent_policy(int fd) {
  struct stat s;
  return fstat(fd,&s)==0 && S_ISDIR(s.st_mode) && s.st_uid==geteuid() &&
    s.st_gid==getegid() && (s.st_mode&0002)==0;
}
static int same(const struct stat *a,const struct stat *b) {
  return a->st_dev==b->st_dev && a->st_ino==b->st_ino;
}
nd_code nd_open(const char *path,int fds[3]) {
  char owned[4097],*part,*slash;
  int cursor=-1,created=0;
  size_t length;
  struct stat before,pinned,named;
  nd_code code=ND_POLICY;
  fds[0]=fds[1]=fds[2]=-1;
  if(!path) return ND_POLICY;
  length=strnlen(path,sizeof(owned));
  if(length<2 || length>4096 || path[0]!='/' || path[length-1]=='/') return ND_POLICY;
  for(size_t i=0;i<length;++i) if((unsigned char)path[i]<0x20 || (unsigned char)path[i]>0x7e) return ND_POLICY;
  memcpy(owned,path,length+1);
  cursor=open("/",O_PATH|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
  if(cursor<0) return ND_IO;
  part=owned+1;
  for(;;) {
    slash=strchr(part,'/'); if(slash)*slash=0;
    if(!*part || strcmp(part,".")==0 || strcmp(part,"..")==0) goto failure;
    int next=openat(cursor,part,(slash?O_PATH:O_RDONLY)|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
    if(next<0)goto failure;
    code=close_one(&cursor,ND_OK);
    if(code!=ND_OK){close_one(&next,code);goto failure;}
    cursor=next;code=ND_POLICY;
    if(!slash)break;
    part=slash+1;
  }
  fds[0]=cursor;cursor=-1;
  if(!parent_policy(fds[0]))goto failure;
  fds[1]=openat(fds[0],"no_backup",O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
  if(fds[1]<0 || !parent_policy(fds[1]))goto failure;
  if(mkdirat(fds[1],child,0700)==0) {
    created=1;
    if(fstatat(fds[1],child,&before,AT_SYMLINK_NOFOLLOW)!=0) {code=ND_IO;goto failure;}
    if(!S_ISDIR(before.st_mode)||before.st_uid!=geteuid()||(before.st_mode&07777&~0700))goto failure;
  } else if(errno!=EEXIST){code=ND_IO;goto failure;}
  fds[2]=openat(fds[1],child,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
  if(fds[2]<0 || fstat(fds[2],&pinned)!=0)goto failure;
  if(!S_ISDIR(pinned.st_mode)||pinned.st_uid!=geteuid()||pinned.st_gid!=getegid())goto failure;
  if(created) {
    if(!same(&before,&pinned))goto failure;
    if(fchmod(fds[2],0700)!=0 || fstat(fds[2],&pinned)!=0){code=ND_IO;goto failure;}
  }
  if((pinned.st_mode&07777)!=0700)goto failure;
  if(fstatat(fds[1],child,&named,AT_SYMLINK_NOFOLLOW)!=0){code=ND_IO;goto failure;}
  if(!S_ISDIR(named.st_mode)||!same(&named,&pinned))goto failure;
  if(fsync(fds[0])!=0 || fsync(fds[1])!=0){code=ND_IO;goto failure;}
  return ND_OK;
failure:
  close_one(&cursor,code);
  // Retain any pinned FDs in fds for the one mandatory caller cleanup.
  return code;
}
