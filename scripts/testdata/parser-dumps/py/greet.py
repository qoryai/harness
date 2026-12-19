#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""A module docstring."""
import logging

# A comment.
def greet(name):  # noqa: E501
    print("Hello there")
    logging.info("Greeting %s", name)
    if not name:
        raise ValueError("No name given")
    label = "Save"
    return t("save.key", "Save it") + label  # type: ignore
