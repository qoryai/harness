// The check of the standard type demo-video: the version named demo, the one film of all demo
// scenarios, demo.mp4, and its WebVTT file demo.vtt, whose first cue is the first screen.
'use strict';

module.exports = (lib) => {
  const { DEMO_FILM, lineList, short } = lib;

  const FILM = `${DEMO_FILM}.mp4`;
  const CUES = `${DEMO_FILM}.vtt`;

  function demoVideo(run, files) {
    run.did('files');
    if (!files.has(FILM)) {
      run.find(`Add ${FILM} to the files: a demo-video version has the film and its WebVTT file.`);
    }
    run.did('cues');
    const lines = lineList(files.get(CUES));
    if (!/^(?:\uFEFF)?WEBVTT(?:[ \t].*)?$/.test(lines[0] || '')) {
      run.find(`Start ${CUES} with the line WEBVTT.`);
      return;
    }
    const first = (lines.find((line) => line.includes('-->')) || '').split('-->')[0].trim();
    if (first !== '00:00:00.000') {
      run.find(`Start the first cue of ${CUES} at 00:00:00.000, the start of the film.\n` +
        (first ? `It starts at ${short(first, 80)}.` : 'It has no cue.'));
    }
  }

  return {
    type: 'demo-video',
    main: CUES,
    words: 'demo video',
    reviewer: null,
    allowed: (name) => name === FILM || name === CUES,
    binary: (name) => name === FILM,
    // Record demos pushes the film from the step results, so end takes no file at the top of
    // the artifact folder as a draft of this type.
    draft: () => false,
    check: demoVideo,
  };
};
