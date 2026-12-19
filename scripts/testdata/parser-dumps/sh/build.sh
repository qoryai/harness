#!/bin/bash
# Builds the thing.
# shellcheck disable=SC2034
set -eu
name="world" # trailing comment
echo "Hello ${name} # not a comment"
greet() {
  # inside a function
  printf "%s\n" "$1"
}
greet "$name"
