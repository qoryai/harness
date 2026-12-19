#!/bin/sh
# resize-image.sh <input> <output> <width> <height>
#
# Writes <output>, a copy of the raster image <input> scaled to <width> x <height> pixels,
# with ffmpeg. The verb command of the checks script runs it in the top folder of the
# checkout, and both paths stay inside that folder. It takes no option. It exits 2 for a
# wrong argument, 1 when ffmpeg is missing or fails, and 0 when it wrote <output>.
set -eu

fail() {
  printf '%s\n' "$@" >&2
  exit 2
}

# The newline of a path, which a real path may not have.
nl='
'

# realpath prints the real path of the folder $1, with every link resolved, or returns 1
# when it does not exist. A command substitution drops trailing newlines, so the . after
# the path keeps them, and a real path with a newline anywhere stops the script.
realpath() {
  real=$(cd -P -- "$1" 2>/dev/null && pwd -P && echo .) || return 1
  real=${real%?.}
  case $real in
    *"$nl"*) fail 'Give a path with no newline.' 'The real path of a folder has one.' ;;
  esac
  printf '%s\n' "$real"
}

[ $# -eq 4 ] || fail 'Give image 4 arguments: <input> <output> <width> <height>.' \
  'Such as: logo.png logo-small.webp 200 50.'
top=$(realpath .) || exit 2

# format prints the ffmpeg format of the file $1 by its extension: only raster formats, so
# that ffmpeg never guesses the format of the content, such as a playlist named logo.png.
format() {
  case $1 in
    *.png | *.PNG) echo png_pipe ;;
    *.jpg | *.jpeg | *.JPG | *.JPEG) echo jpeg_pipe ;;
    *.webp | *.WEBP) echo webp_pipe ;;
    *.gif | *.GIF) echo gif ;;
    *) fail 'Give a .png, .jpg, .jpeg, .webp or .gif file.' "$1 has another extension." ;;
  esac
}

# inside prints the real path of the file $1: its folder resolved with every link, inside
# the checkout and outside .git. The file itself is no link, and the path has no newline.
inside() {
  case $1 in
    *"$nl"*) fail 'Give a path with no newline.' 'A path of the call has one.' ;;
  esac
  [ ! -h "$1" ] || fail 'Give a path that is no link.' "$1 is a link."
  case $1 in
    */*) folder=${1%/*} ;;
    *) folder=. ;;
  esac
  real=$(realpath "${folder:-/}") || {
    [ $? -ne 2 ] || exit 2
    fail 'Give a path in a folder that exists.' "The folder of $1 does not exist."
  }
  case $real/ in
    "$top"/*) ;;
    *) fail 'Give a path inside the checkout.' "$1 is outside it." ;;
  esac
  case ${real#"$top"}/ in
    */.git/*) fail 'Give a path outside .git.' "$1 is in it." ;;
  esac
  [ ! -h "$real/${1##*/}" ] || fail 'Give a path that is no link.' "$1 is a link."
  printf '%s/%s\n' "$real" "${1##*/}"
}

# size checks the width or height $1, named $2: a whole number from 1 to 16383, the largest
# side of a WebP image.
size() {
  case $1 in
    '' | 0* | *[!0-9]*)
      fail "Give the $2 as a whole number from 1 to 16383." "The $2 is \"$1\"." ;;
  esac
  [ ${#1} -le 5 ] && [ "$1" -le 16383 ] ||
    fail "Give the $2 as a whole number from 1 to 16383." "The $2 is $1."
}

from=$(format "$1") || exit 2
format "$2" >/dev/null || exit 2
input=$(inside "$1") || exit 2
output=$(inside "$2") || exit 2
size "$3" width
size "$4" height
[ -f "$input" ] || fail 'Give an input file that exists.' "$1 is no file."
[ ! -d "$output" ] || fail 'Give an output path that is no folder.' "$2 is a folder."
# The verb sees no change under .qory/ at the top or in a path that git ignores, so the
# output goes to neither.
case ${output#"$top"/} in
  .qory/*) fail 'Give an output path outside .qory.' "$2 is in it." ;;
esac
ignored=0
git check-ignore -q -- "${output#"$top"/}" 2>/dev/null || ignored=$?
[ "$ignored" -eq 1 ] || fail 'Give an output path that git does not ignore.' \
  "$2 is ignored, or the folder is no git checkout."
command -v ffmpeg >/dev/null 2>&1 || {
  echo 'Report "Blocked: no tool can resize images": ffmpeg is missing.' >&2
  exit 1
}
case $output in
  *.webp | *.WEBP)
    ffmpeg -hide_banner -encoders 2>/dev/null | grep -q ' libwebp' || {
      echo 'Report "Blocked: no tool can write WebP": ffmpeg has no WebP encoder.' >&2
      exit 1
    }
    ;;
esac

# ffmpeg writes a file in a new folder beside the output, which then replaces the output, so
# a failed call leaves the output as it was, and the input may be the output.
work=$(mktemp -d "${output%/*}/.resize-image.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
trap 'exit 1' HUP INT TERM
written=$work/image.${output##*.}
ffmpeg -hide_banner -loglevel error -nostdin -protocol_whitelist file -f "$from" \
  -i "file:$input" -vf "scale=$3:$4" -frames:v 1 -update 1 -y "file:$written" || exit 1
mv -f -- "$written" "$output"
