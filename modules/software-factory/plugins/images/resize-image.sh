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

[ $# -eq 4 ] || fail 'Give image 4 arguments: <input> <output> <width> <height>.' \
  'Such as: logo.png logo-small.webp 200 50.'
top=$(pwd -P)

# format prints the ffmpeg format of the file $1 by its extension: only raster formats, so
# that ffmpeg never guesses the format of the content, such as a playlist named logo.png.
format() {
  case $1 in
    *.png | *.PNG) echo png_pipe ;;
    *.jpg | *.jpeg | *.JPG | *.JPEG) echo jpeg_pipe ;;
    *.webp | *.WEBP) echo webp_pipe ;;
    *.gif | *.GIF) echo gif ;;
    *) fail 'Give a .png, .jpg, .jpeg, .webp or .gif file.' "$1 is none." ;;
  esac
}

# inside prints the real path of the file $1: its folder resolved with every link, inside
# the checkout and outside .git. The file itself is no link.
inside() {
  [ ! -h "$1" ] || fail 'Give a path that is no link.' "$1 is a link."
  case $1 in
    */*) folder=${1%/*} ;;
    *) folder=. ;;
  esac
  real=$(cd -P -- "${folder:-/}" 2>/dev/null && pwd -P) ||
    fail 'Give a path in a folder that exists.' "The folder of $1 does not exist."
  case $real/ in
    "$top"/*) ;;
    *) fail 'Give a path inside the checkout.' "$1 is outside it." ;;
  esac
  case ${real#"$top"}/ in
    */.git/*) fail 'Give a path outside .git.' "$1 is in it." ;;
  esac
  printf '%s/%s\n' "$real" "${1##*/}"
}

# size checks the width or height $1, named $2: a whole number from 1 to 16383, the largest
# side of a WebP image.
size() {
  case $1 in
    '' | 0* | *[!0-9]*) fail "Give the $2 as a whole number from 1 to 16383." "$1 is none." ;;
  esac
  [ ${#1} -le 5 ] && [ "$1" -le 16383 ] ||
    fail "Give the $2 as a whole number from 1 to 16383." "$1 is larger."
}

from=$(format "$1") || exit 2
format "$2" >/dev/null || exit 2
input=$(inside "$1") || exit 2
output=$(inside "$2") || exit 2
size "$3" width
size "$4" height
[ -f "$input" ] || fail 'Give an input file that exists.' "$1 is no file."
[ ! -d "$output" ] || fail 'Give an output path that is no folder.' "$2 is a folder."
command -v ffmpeg >/dev/null 2>&1 || {
  echo 'Report to a member: this image has no ffmpeg.' >&2
  exit 1
}
case $output in
  *.webp | *.WEBP)
    ffmpeg -hide_banner -encoders 2>/dev/null | grep -q ' libwebp' || {
      echo 'Report to a member: the ffmpeg of this image cannot write WebP.' >&2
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
