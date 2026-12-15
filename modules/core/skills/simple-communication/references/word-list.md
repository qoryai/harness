# Word list

Open this file when you check the words in a draft (sentence rules 10 to 20 in [the
skill](../SKILL.md)). A project's word list comes before this file.

## Delete

- just, simply, really, basically, very, actually, essentially
- easy, easily, simple, straightforward, obviously, clearly, of course, naturally
- note that, it's important to note, please note, keep in mind, it's worth noting
- please, in an instruction
- honestly, to be fair, frankly, to be honest
- you're absolutely right, great question, happy to help
- I think, I believe, we believe, in my opinion
- fwiw, imho, ymmv, tl;dr
- !

## Openers that announce a point

Delete the opener; the sentence after it is the point: here's the thing, here's why, let me
explain, the truth is, let me be clear, it turns out, make no mistake, the next section
explains, this page covers. For "the stakes are high" or "the impact is significant",
write the consequence in numbers.

## Plain words

| Avoid | Write |
|---|---|
| utilize, leverage | use; or the exact verb, such as "build on" |
| prior to | before |
| facilitate | help, let |
| in the event that | if |
| initiate, commence | start |
| has the ability to, is able to | can |
| terminate, abort, kill (a process) | stop, end, cancel, exit |
| execute | run |
| regarding, with regard to | about |
| in order to | to |
| it is required that | must |
| a number of, various | the number, or the list |
| via | through, with, by |
| impact (verb) | affect |
| etc., e.g., i.e. | and so on, for example, that is |

## Verbs hidden in nouns

| Avoid | Write |
|---|---|
| approval was granted | you approved it |
| make a determination | decide |
| perform a validation of | check, validate |
| the implementation of the change | the change |
| descoped | not part of this change |
| non-goals | what this change will not do |
| disposition | what I decided |

## Metaphor, idiom and process jargon

| Avoid | Write |
|---|---|
| blast radius | the affected services, users or files |
| off the shelf, out of the box | built in, ready-made |
| circle back, revisit later | the date, or the condition for the next step |
| deep dive | what you examined, by name |
| move the needle, game-changer | what changes, in numbers |
| moving forward, going forward | next; or the date |
| source of truth | the primary record |
| surface the delta | list the differences |
| the pipeline, the gate (as the subject) | the change or the reader, with what happens to it |

## Verbs for software and data

| Avoid | Write |
|---|---|
| the server sees the header | the server reads the header |
| the parser wants a closing brace | the parser requires a closing brace |
| the registry answered that the image is missing | the registry returned `404` for the image |
| the linter refused the change | the change fails the lint check, because … |
| the config holds the port | the port is set to `8080` in the config |
| the job writes to its own directory | the job writes to `build/out/` |

## Words that age

| Avoid | Write |
|---|---|
| currently, at the moment | nothing; the present tense is enough |
| new, brand-new | the release or date it arrived in |
| latest, newest | the number of that version |
| old, outdated | the version that replaced it |
| soon, shortly | a date, or no promise |
| recently, lately | the exact date |
| now supports | supports |
| higher, lower (version) | later, earlier |

## Claims nobody can check

| Avoid | Write |
|---|---|
| fastest, best, simplest | the measurement: "imports 1 GB in 40 s" |
| robust, powerful, seamless, effortless, elegant | what it does |
| guarantees, ensures, prevents (said of a security control) | helps prevent; and name the control |
| X % faster, with nothing linked | the number, what was measured, and a link to the run |
| better than tool Y | what this tool does |

## Terms that exclude

Replace these every time, in prose and in identifiers you add. Rename an existing
identifier in a separate change.

| Replace | With |
|---|---|
| "whitelist", "blacklist" (noun) | allowlist, denylist |
| "whitelist", "blacklist" (verb) | allow, deny |
| "graylist" | provisional list |
| "master" (a branch, a node, a copy) | main, primary, controller, parent |
| "master" and "slave" | primary and replica |
| "sanity check" | quick check, validation |
| "dummy" value | placeholder |
| "grandfathered" | exempt |
| "crippled", "lame", "gimpy" | limited, broken, or what is wrong |
| "turn a blind eye", "blind to" | ignore, unaware of |
| "man-hours", "manpower" | person-hours, staff |
| "manned", "man-made" | staffed, artificial |
| "you guys", "guys" | everyone, all of you |
| "he" for any person | they |
| "ghetto", "gypped" | makeshift, cheated |
| "ninja", "rockstar", "guru" | expert |
| "man-in-the-middle" attack | attack by an on-path attacker |
| "DMZ" | perimeter network |
| "native" (of people) | who you mean |
| "mom test" | first-time user test |
| "gray-box" (testing) | "translucent-box" |

## Constructions that translate badly

- **Phrasal verbs.** "Carry out" becomes "run", "hold off" becomes "delay". "Set up", "log
  in" and "sign in" are fine.
- **Noun stacks.** At most two nouns in front of a noun.
- **Dropped "that".** "Check that the port is free", not "check the port is free".
- **Conjunctions with two meanings.** Write "because", not "as" or "since"; "although",
  not "while"; "after", not "once"; "whether", not "if", when there are alternatives.
- **Local seasons and quarters.** Write the date as `2026-03-04`.
