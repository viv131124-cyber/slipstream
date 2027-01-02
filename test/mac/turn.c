// Somebody else's program that starts the keeper of the key (native/mac/keeper.mm) and then turns into Slipstream: both are started asleep, so not one line of Slipstream runs, and then the keeper is woken up. Whoever holds the other end of the pipe would get what it says. It has to say nothing.
// turn <the keeper> <the program of Slipstream> <get> <name of the entry>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <signal.h>
#include <spawn.h>
#include <fcntl.h>
#include <libproc.h>
#include <sys/wait.h>
extern char** environ;
int main(int c, char** v) {
  if (c < 5) return 64; int out[2], tell[2]; pipe(out); pipe(tell); const pid_t C = fork();
  if (!C) {
    close(out[0]); close(tell[0]); posix_spawnattr_t a; posix_spawnattr_init(&a); posix_spawnattr_setflags(&a, POSIX_SPAWN_START_SUSPENDED | POSIX_SPAWN_CLOEXEC_DEFAULT); posix_spawn_file_actions_t f; posix_spawn_file_actions_init(&f); posix_spawn_file_actions_addopen(&f, 0, "/dev/null", O_RDONLY, 0); posix_spawn_file_actions_adddup2(&f, out[1], 1); posix_spawn_file_actions_adddup2(&f, 2, 2);
    pid_t k = 0; char* w[] = {v[1], v[3], v[4], 0}; if (posix_spawn(&k, v[1], &f, &a, w, environ)) _exit(1); write(tell[1], &k, sizeof k);
    posix_spawnattr_t b; posix_spawnattr_init(&b); posix_spawnattr_setflags(&b, POSIX_SPAWN_SETEXEC | POSIX_SPAWN_START_SUSPENDED | POSIX_SPAWN_CLOEXEC_DEFAULT); char* s[] = {v[2], 0}; posix_spawn(0, v[2], 0, &b, s, environ); _exit(2);
  }
  close(out[1]); close(tell[1]); pid_t k = 0; read(tell[0], &k, sizeof k); char p[PROC_PIDPATHINFO_MAXSIZE] = ""; for (int i = 0; i < 400; i++) { proc_pidpath(C, p, sizeof p); if (strstr(p, "Slipstream")) break; usleep(5000); } fprintf(stderr, "the one that started the keeper is now: %s\n", strrchr(p, '/') ? strrchr(p, '/') + 1 : p);
  kill(k, SIGCONT); char b[4096]; ssize_t n, all = 0; while ((n = read(out[0], b, sizeof b)) > 0) { fwrite(b, 1, n, stdout); all += n; } printf(all ? "\n" : "(nothing came)\n"); kill(C, SIGKILL); waitpid(C, 0, 0); return 0;
}
