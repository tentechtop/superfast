# Public hardlink fixture probe

The first journal consumer run remains failed: 120/126 assertions passed, while
three `linkat` fixture constructions returned false and their absent targets then
loaded as missing. That run did not capture errno. This new probe cannot establish
the historical cause, and does not rerun or rewrite those 126 assertions.

The root links `hardlink_probe.c` against the already built x86_64 core static
library and runs `<actual-probe> <fresh-shell-owned-0700-root>`. The author only
writes source and formats it; compilation and ADB stay with the root. No new
mathematical vectors, crypto, APP data, PIN or production source are involved.

The probe creates one synthetic public source with mode 0600. For the fixed
record/lock/pending names, it captures `linkat`'s immediate numeric errno and a
stable English errno token, then records source UID/mode/nlink and target stat.
It does not use strerror, emit paths/payload or infer SELinux from an errno.
Only actual same-device/inode, own-UID, regular 0600 targets with nlink>1 qualify
as constructed hardlink fixtures. Only then does it call the corresponding
`tj_load` or `tj_compare_and_swap` and require FILE_POLICY with whole zero output.
Absent/unconstructable targets are `blocked` and the guard is `not_run`.

Marker: `SUPERFAST_TASK_JOURNAL_HARDLINK_PROBE_RESULT:`. Format:
`superfast.f8.task-journal-hardlink-probe-result.v1`. Exit 0 means all three real
guard observations passed; exit 1 means a constructed-fixture guard failed;
exit 2 means a fixture/environment was blocked. Counts distinguish failed,
blocked and not_run. The source/links are retained in the test namespace.

The fresh PID/namespace/errno observations do not overwrite the first run's
missing cause. APP UID, trusted financial payload, funds, power loss and
professional approval remain outside this diagnostic.
