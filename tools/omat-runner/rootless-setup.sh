#!/usr/bin/env bash
# Run in the dedicated worker user's own login session. Only the two lines
# intended for the operator's Compose env file may go to stdout.
set -euo pipefail
umask 077

die() {
  printf 'Omat Rootless Docker: %s\n' "$*" >&2
  exit 1
}

check_account() {
  local uid=$1 runtime="/run/user/$1" groups
  [[ $uid =~ ^[1-9][0-9]*$ ]] || die 'Bitte als eigener, unprivilegierter Worker-Benutzer anmelden.'
  groups=$(id -Gn)
  [[ ! " $groups " =~ [[:space:]](root|docker|sudo|wheel)[[:space:]] ]] ||
    die 'Der Worker darf keiner der Gruppen root, docker, sudo oder wheel angehören.'
  [[ ! -w /var/run/docker.sock && ! -w /run/docker.sock ]] ||
    die 'Der Worker hat Zugriff auf den System-Docker. Diesen Zugriff zuerst entfernen.'
  [[ ${XDG_RUNTIME_DIR:-} == "$runtime" && -d $runtime && ! -L $runtime &&
     $(stat -c '%u %a' "$runtime") == "$uid 700" ]] ||
    die "Eigene Login-Sitzung mit privatem $runtime erforderlich."
  systemctl --user show-environment >/dev/null ||
    die 'Keine systemd-Benutzersitzung. Bitte direkt als Worker anmelden.'
  [[ $(loginctl show-user "$uid" -p Linger --value) == yes ]] ||
    die "Für den automatischen Start als Host-Administrator loginctl enable-linger $uid ausführen."
  local file="/sys/fs/cgroup/user.slice/user-$uid.slice/user@$uid.service/cgroup.controllers" controllers controller
  [[ -r $file ]] || die 'Der Worker benötigt systemd mit cgroup v2.'
  controllers=$(<"$file")
  for controller in cpu memory pids; do
    [[ " $controllers " == *" $controller "* ]] ||
      die "Controller $controller fehlt. Für user@$uid.service cpu memory pids delegieren (siehe README)."
  done
}

check_worker() {
  local uid=$1 owner=$2 gid=$3 mode=$4 info=$5
  [[ $owner == "$uid" && $gid =~ ^[1-9][0-9]*$ && ( $mode == 660 || $mode == 1660 ) ]] ||
    die 'Der Docker-Socket muss dem Worker gehören, eine eigene Gruppe haben und Modus 0660 oder 1660 verwenden.'
  grep -Fxq 'name=rootless' <<< "$info" || die 'Der Docker-Dienst läuft nicht im Rootless-Modus.'
  grep -Fxq 'name=seccomp,profile=builtin' <<< "$info" || die 'Das Docker-Standardprofil für seccomp fehlt.'
  grep -Fxq 'systemd|2|true|true|true|true|linux' <<< "$info" ||
    die 'Docker benötigt systemd, cgroup v2 und Limits für CPU, Speicher, Prozesse und Swap.'
  printf 'OMAT_ROOTLESS_UID=%s\nOMAT_ROOTLESS_GID=%s\n' "$uid" "$gid"
}

main() {
  [[ $(uname -s) == Linux ]] || die 'Dieses Setup benötigt einen Linux-Host mit systemd.'
  local cmd uid socket owner gid mode info attempt
  for cmd in docker systemctl loginctl stat timeout; do
    command -v "$cmd" >/dev/null || die "Fehlendes Programm: $cmd"
  done
  uid=$(id -u)
  check_account "$uid"
  socket="/run/user/$uid/docker.sock"
  # Never inherit a remote Docker context, TLS settings or the system socket.
  unset DOCKER_CONTEXT DOCKER_HOST DOCKER_TLS_VERIFY DOCKER_TLS_CERTDIR DOCKER_CERT_PATH DOCKER_CONFIG
  [[ ! -L $socket && ( ! -e $socket || -S $socket ) ]] || die "Ungültiger Socket: $socket"
  if ! systemctl --user cat docker.service >/dev/null 2>&1; then
    [[ ! -e $socket ]] || die "Vorhandener Socket ohne docker.service: $socket"
    for cmd in newuidmap newgidmap dockerd-rootless-setuptool.sh; do
      command -v "$cmd" >/dev/null || die "Fehlendes Programm: $cmd (uidmap und docker-ce-rootless-extras installieren)"
    done
    # Docker's installer checks subordinate ID ranges and user namespaces.
    dockerd-rootless-setuptool.sh install >&2
  fi
  systemctl --user enable --now docker.service >&2
  local format='{{range .SecurityOptions}}{{println .}}{{end}}{{.CgroupDriver}}|{{.CgroupVersion}}|{{.CPUCfsQuota}}|{{.MemoryLimit}}|{{.PidsLimit}}|{{.SwapLimit}}|{{.OSType}}'
  for attempt in {1..20}; do
    if [[ -S $socket && ! -L $socket ]] &&
       info=$(timeout 5 docker --host "unix://$socket" info --format "$format"); then
      read -r owner gid mode < <(stat -c '%u %g %a' "$socket")
      check_worker "$uid" "$owner" "$gid" "$mode" "$info"
      return
    fi
    sleep 1
  done
  die "Docker unter $socket nicht erreichbar. Mit journalctl --user -u docker.service prüfen."
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  main
fi
