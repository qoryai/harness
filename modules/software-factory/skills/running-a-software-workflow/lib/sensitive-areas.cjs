// The sensitive areas that the change of a run touches, on every track: each file that differs
// between the tree of the base of a folder of the run and its HEAD, both paths of a rename,
// matched by areaOf against the areas of trackLists, those of short-path.json with the changes
// of qory.yaml (lib/short-path.cjs). Those changes are qory.harness_extensions of inputs.json:
// qory reads them from the target's qory.yaml before the switch to the work branch, so the
// branch cannot change its own areas. The folders are the working folder and each folder of
// qory.change_requests, whose files are named "<name>: <path>", as verbs/files.cjs names them.
// The base of a folder is the tree of its qory.branch_base: where the work branch was cut from
// the target's history, or the base's head after a merge of the base with no conflict. After a
// merge of the base with conflicts, qory.merge_start, it is the head of the base that the merge
// took in, when that is newer (git.baseCommit). The trees give the change of the branch, also
// in a checkout with no history. matrix writes the areas to the verification and its record.
// shortcut: a path under .qory counts as any other path; replace it when one is seen there.
'use strict';

const git = require('./git.cjs');

// The first line of each fault of the areas, which workflow-verify-implementation names: the
// session stops the run with the line "The run could not list the sensitive areas of the
// change."
const FAULT = 'End the run: the sensitive areas of the change are unknown.';

module.exports = (lib) => {
  const { Context, Missing, areaOf, trackLists } = lib;
  const starts = require('./start.cjs')(lib);

  // fail returns the Missing of a fault of the areas, with cause on the line after FAULT.
  const fail = (cause) => new Missing(FAULT, [`${cause}.`]);

  // baseTree returns the tree or commit that the change of the checkout dir counts from: the
  // head of the base of merge when the merge took in a base newer than branchBase, else the
  // tree of branchBase. A checkout that lacks it throws the fault, with where, the folder.
  function baseTree(io, dir, { branchBase, merge }, where) {
    const base = git.baseCommit(dir, io.env, { branchBase, merge });
    const from = base === branchBase.commit ? branchBase.tree : base;
    if (git.git(dir, ['cat-file', '-e', `${from}^{tree}`], { env: io.env }).status !== 0) {
      throw fail(`The checkout${where} lacks ${from.slice(0, 12)}, where the work branch was ` +
        'cut');
    }
    return from;
  }

  // touchedAreas returns [{ area, files }] for the folders of the run, one entry for each area
  // with a changed file, in the order of the areas, each file in the order of the folders and
  // of git. A folder with no qory.branch_base throws the fault. qory is the member qory of
  // inputs, the path of the inputs.json of the run, whose qory.harness_extensions has the
  // changes of qory.yaml; root is the artifact folder of the session, top the working folder,
  // and head its commit.
  function touchedAreas(io, { inputs, qory, root, top, head }) {
    const folders = [{ name: null, folder: '.', dir: top, head },
      ...starts.foldersOf(qory, fail).map(({ name, folder }) => {
        const dir = starts.folderTop(io, top, folder);
        return { name, folder, dir, head: git.head(dir, io.env) };
      })].map((one) => ({ ...one, ...starts.baseMembers(qory, fail, one.folder) }));
    const bare = folders.find((one) => !one.branchBase);
    if (bare) {
      throw fail(bare.name ? `qory wrote no branch_base for ${bare.folder} in ` +
        'qory.change_requests' : 'qory wrote no qory.branch_base');
    }
    const context = new Context(root, 'check', io.home);
    context.inputs = inputs;
    context.plugin = io.plugin;
    const { areas } = trackLists(context);
    const found = new Map();
    for (const one of folders) {
      const from = baseTree(io, one.dir, one, one.name ? ` ${one.folder}` : '');
      for (const file of git.treeChanges(Missing, one.dir, io.env, from, one.head)) {
        const area = areaOf(file, areas);
        if (!area) continue;
        if (!found.has(area.name)) found.set(area.name, []);
        found.get(area.name).push(one.name ? `${one.name}: ${file}` : file);
      }
    }
    return areas.filter((one) => found.has(one.name))
      .map((one) => ({ area: one.name, files: found.get(one.name) }));
  }

  return { touchedAreas };
};

module.exports.FAULT = FAULT;
