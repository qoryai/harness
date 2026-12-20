// The sensitive areas that the change of a run touches, on every track: each file that differs
// between the tree of qory.branch_base and the commit head, both paths of a rename, matched by
// areaOf against the areas of trackLists, those of short-path.json with the changes of
// qory.yaml (lib/short-path.cjs). qory.branch_base is where the work branch was cut from the
// target's history, or the base's head after a merge of the base, so the trees give the change
// of the branch, also in a checkout with no history. matrix writes the areas to the
// verification and its record; report-build lists their files in the text of the pull request.
// shortcut: only the working folder counts, not a folder of qory.change_requests; replace it when
// the verification names the folder of a file. A path under .qory counts as any other path.
'use strict';

const git = require('./git.cjs');

// The most files of one area that the text of a pull request lists.
const MOST_LISTED = 50;

module.exports = (lib) => {
  const { Context, Missing, areaOf, trackLists } = lib;

  // touchedAreas returns [{ area, files }] for the commit head of the checkout top, one entry
  // for each area with a changed file, in the order of the areas, each file in the order of
  // git, or null with no branchBase, qory.branch_base as branchBaseOf of lib/start.cjs reads
  // it. inputs is the path of the inputs.json of the run, whose qory.harness_extensions has the
  // changes of qory.yaml, and root the artifact folder of the session.
  function touchedAreas(io, { inputs, branchBase, root, top, head }) {
    if (!branchBase) return null;
    const context = new Context(root, 'check', io.home);
    context.inputs = inputs;
    context.plugin = io.plugin;
    const { areas } = trackLists(context);
    const found = new Map();
    for (const file of git.treeChanges(Missing, top, io.env, branchBase.tree, head)) {
      const area = areaOf(file, areas);
      if (!area) continue;
      if (!found.has(area.name)) found.set(area.name, []);
      found.get(area.name).push(file);
    }
    return areas.filter((one) => found.has(one.name))
      .map((one) => ({ area: one.name, files: found.get(one.name) }));
  }

  // areasText returns the part of the text of a pull request for touched, as touchedAreas
  // returns it: the heading, then under each area's name its files, at most MOST_LISTED, and
  // "and <N> more" for the rest. With no area it returns ''.
  function areasText(touched) {
    if (!touched || !touched.length) return '';
    const parts = touched.map(({ area, files }) => [`### ${area}`, '',
      ...files.slice(0, MOST_LISTED).map((file) => `- \`${file}\``),
      ...(files.length > MOST_LISTED ? [`- and ${files.length - MOST_LISTED} more`] : [])]
      .join('\n'));
    return ['## Sensitive areas', ...parts].join('\n\n');
  }

  return { touchedAreas, areasText };
};

module.exports.MOST_LISTED = MOST_LISTED;
