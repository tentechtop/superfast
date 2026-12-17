#define _GNU_SOURCE 1
#include "creation_observation.h"
#include <fcntl.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
/* Existing-only variant is necessary because original nd_open creates a vault
 * child. Do not call that write-side factory merely to observe old state. */
int co_open_context_no_backup(const char *path){
  char owned[4097];if(!path)return -1;size_t n=strnlen(path,sizeof(owned));if(n<2||n>4096||path[0]!='/'||path[n-1]=='/')return -1;
  for(size_t i=0;i<n;++i)if((unsigned char)path[i]<0x20||(unsigned char)path[i]>0x7e)return -1;
  memcpy(owned,path,n+1);int cursor=open("/",O_PATH|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);if(cursor<0)return -1;
  char *part=owned+1;for(;;){char *slash=strchr(part,'/');if(slash)*slash=0;
    if(!*part||!strcmp(part,".")||!strcmp(part,"..")){close(cursor);return -1;}
    int next=openat(cursor,part,(slash?O_PATH:O_RDONLY)|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);if(close(cursor)!=0){if(next>=0)close(next);return -1;}if(next<0)return -1;cursor=next;if(!slash)break;part=slash+1;
  }
  struct stat data,backup,before;if(fstat(cursor,&data)!=0||!S_ISDIR(data.st_mode)||data.st_uid!=geteuid()||data.st_gid!=getegid()||(data.st_mode&0002)||fstatat(cursor,"no_backup",&before,AT_SYMLINK_NOFOLLOW)!=0){close(cursor);return -1;}
  int fd=openat(cursor,"no_backup",O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
  int valid=fd>=0&&fstat(fd,&backup)==0&&S_ISDIR(backup.st_mode)&&backup.st_uid==geteuid()&&backup.st_gid==getegid()&&!(backup.st_mode&0002)&&before.st_dev==backup.st_dev&&before.st_ino==backup.st_ino;
  if(close(cursor)!=0)valid=0;if(!valid&&fd>=0){close(fd);fd=-1;}return fd;
}
