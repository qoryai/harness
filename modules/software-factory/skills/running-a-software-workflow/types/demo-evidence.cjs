// The check of the type demo-evidence: scenario-<N>.json, one artifact per demo scenario,
// against schemas/demo-evidence.schema.json and the newest demo script of the scenario. A push
// from a session whose QORY_SESSION_WORKFLOW is not Record demos is refused; a push with no
// such variable is not.
'use strict';

const { isDeepStrictEqual } = require('node:util');

module.exports = (lib) => {
  const { DEMO_FILM, MEDIA, RECORD_DEMOS, jsonFile, newestNamed, parseJson, plural, scenarioFile,
    short, SCENARIO_JSON } = lib;

  function demoEvidence(run, files) {
    if (run.context.mode === 'push') {
      run.did('workflow');
      const workflow = (run.context.env || process.env).QORY_SESSION_WORKFLOW;
      if (workflow && workflow !== RECORD_DEMOS) {
        run.find('Push no demo evidence from this session: only Record demos pushes it.\n' +
          `This session runs the workflow ${workflow}.`);
        return;
      }
    }
    const one = scenarioFile(run, 'demo-evidence', files);
    if (!one) return;
    const data = jsonFile(run, 'demo-evidence', one.name, files.get(one.name));
    if (!data) return;
    run.did('scenario');
    if (data.scenario !== one.scenario) {
      run.find(`Name the file ${data.scenario}.json, after its scenario: it is ${one.name}.`);
      return;
    }
    run.did('versions');
    if (data.script.type !== 'demo-script' || data.script.name !== data.scenario) {
      run.find(`Set /script of ${one.name} to a demo-script version named ${data.scenario}.\n` +
        `It is ${data.script.type} ${data.script.name}.`);
    }
    if (data.media && (data.media.type !== MEDIA.film || data.media.name !== DEMO_FILM)) {
      run.find(`Set /media of ${one.name} to a ${MEDIA.film} version named ${DEMO_FILM}.\n` +
        `It is ${data.media.type} ${data.media.name}.`);
    }
    run.did('demo script');
    const newest = newestNamed(run.context, 'demo-script', data.scenario, one.name);
    if (!newest) {
      run.find(`Push the demo script of ${data.scenario} before its evidence.\nThe artifacts ` +
        `have no demo-script version named ${data.scenario}.`);
      return;
    }
    const script = parseJson(newest.text, `demo-script ${data.scenario} version ` +
      `${newest.number}`, 'steps');
    if (!isDeepStrictEqual(data.stand_ins, script.stand_ins)) {
      run.find(`Set /stand_ins of ${one.name} to that of the demo script.\nThe two differ.`);
    }
    // Each step of the script has a row, and a step that the run did not reach has the verdict
    // not-reached.
    if (data.steps.length !== script.steps.length) {
      run.find(`Give ${one.name} ${plural(script.steps.length, 'step')}, one per step of the ` +
        'demo script.\nA step that the run did not reach has the verdict not-reached. ' +
        `${one.name} has ${data.steps.length}.`);
    }
    data.steps.forEach((step, place) => {
      const scripted = script.steps[place];
      const title = scripted && scripted.title;
      if (step.title !== title) {
        run.find(`Set the title of step ${place + 1} of ${one.name} to that of the demo script.` +
          `\n${title ? `That title is ${short(title, 80)}` : 'The script has no such step'}.`);
      }
    });
  }

  return {
    type: 'demo-evidence',
    main: 'scenario-<N>.json',
    words: 'demo evidence',
    reviewer: null,
    mainOptional: true,
    allowed: (name) => SCENARIO_JSON.test(name),
    // A scenario-<N>.json at the top of the artifact folder may be a demo script or a demo
    // evidence, so end takes none of them as a draft of this type.
    draft: () => false,
    check: demoEvidence,
  };
};
