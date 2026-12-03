// The extensions of the module software-factory in a proposal check: the keys that a repository
// sets under harness.extensions.software-factory, which context.extensions() reads from the
// inputs.json that --inputs gives, else from the harness report. The check against
// extensions.schema.json is check of lib/repository-settings.cjs, the one check of that schema.
'use strict';

const repositorySettings = require('./repository-settings.cjs');

module.exports = (lib) => {
  const { Missing } = lib;

  // extensionsFix returns the finding for a value of a key that short-path.json cannot take:
  // the first line with the fix, at most 100 characters, as action has at most 46, and the
  // line after it with the cause and the values.
  const extensionsFix = (action, cause) =>
    `Fix ${repositorySettings.PLACE}: ${action}.\n${cause}.`;

  // factoryExtensions returns the keys of software-factory that context.extensions() reads,
  // or {} with none, after check of lib/repository-settings.cjs checked all of them against
  // extensions.schema.json. A key that is not in the schema, or a value of another shape,
  // throws every finding of that check, each with its cause on the line after its fix: the
  // check exits 3. Each check then reads only its keys.
  function factoryExtensions(context) {
    const changes = context.extensions()['software-factory'];
    if (changes === undefined) return {};
    const findings = repositorySettings.check(changes);
    if (findings.length) throw new Missing(findings[0], findings.slice(1), true);
    return changes;
  }

  // personRun reports whether inputs, the path of the inputs.json of --inputs, is of a run
  // with no store, such as a run that a person starts with qory run: its qory.start_artifacts
  // is "". qory writes the folder of the pulled artifacts there for a run that Qory Apiary
  // dispatched, whose inputs have its destinations and records. A file that cannot be read is
  // no such run: the check of its extensions reports it. env is the env of the verb, bound to
  // its harness home, whose secret values no line shows. cwd is the working folder of the
  // verb, which a relative path of inputs starts from; with none, the folder of the process.
  function personRun(inputs, env, cwd) {
    if (!inputs) return false;
    const got = repositorySettings.readQory(cwd || process.cwd(), inputs, env);
    return !got.problem && repositorySettings.isMap(got.qory) && got.qory.start_artifacts === '';
  }

  return { factoryExtensions, extensionsFix, personRun };
};
