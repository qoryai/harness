// The agent that fills a role of one agent, as roles.json of the harness home binds it. qory
// writes that file at the compose, and a checkout or a stack may bind a role to another agent.
// Also the workflow of the session, from inputs.json of the same home.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The words that start the line of a failure to read roles.json.
const COMPOSE = 'Compose the harness with qory again';
// The roles whose agent the checks read: planner, check-writer, developer and debugger in
// lib/blocked-criterion.cjs, spec-review in types/spec.cjs. The report of such an agent is
// .reports/<agent>-<n>.md, so its name needs the form of NAME, while qory allows more, such
// as a dot.
const READ = new Set(['agents/planner', 'agents/check-writer', 'agents/developer',
  'agents/debugger', 'agents/spec-review']);

module.exports = (lib) => {
  const { Missing, NAME, isObject, plainLine, pluginHome } = lib;

  // homeOf returns the harness home of plugin, a plugin folder, as pluginHome finds it, or
  // null with no plugin folder or no home. It reads no QORY_HARNESS_HOME, so a call cannot
  // set the roles.json that the checks read: a check in a session, end --offline and the tool
  // guard all take the home that pluginHome finds from the path that started their script.
  function homeOf(plugin) {
    return plugin ? pluginHome(plugin) : null;
  }

  // agentOf returns the agent of role, such as planner, in <home>/roles.json: the agent of
  // the row whose role is agents/<role> and that is no member of a group. It returns
  // fallback, the agent of software-factory, when home is null, the home has no roles.json,
  // or the file has no such row. A roles.json that cannot be read, is not valid JSON or is in
  // another form throws a Missing, as does a row of any role of one agent with no agent name,
  // or a row of a role of READ whose agent has a name outside NAME, so that a check that reads
  // one role finds a fault in the row of another.
  function agentOf(home, role, fallback) {
    if (!home) return fallback;
    const file = path.join(home, 'roles.json');
    if (!fs.existsSync(file)) return fallback;
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      throw new Missing(`${COMPOSE}: roles.json cannot be read.`, [`${file} cannot be read.`]);
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Missing(`${COMPOSE}: roles.json is not valid JSON.`, [`${file} does not parse.`]);
    }
    if (!isObject(data) || !Array.isArray(data.roles)) {
      throw new Missing(`${COMPOSE}: roles.json is not in the form qory writes.`,
        [`${file} has no list roles.`]);
    }
    const single = data.roles.filter((one) => isObject(one) && typeof one.role === 'string' &&
      one.role.startsWith('agents/') && one.group !== true);
    for (const one of single) {
      if (typeof one.agent !== 'string' || !one.agent) {
        throw new Missing(`${COMPOSE}: a row of roles.json has no agent name.`,
          [`The row of ${plainLine(one.role)} in ${file} has no agent name.`]);
      }
      if (READ.has(one.role) && !NAME.test(one.agent)) {
        const name = one.role.slice('agents/'.length);
        throw new Missing(`Set the agent of ${name} to one whose name the harness accepts.`,
          [`"${plainLine(one.agent)}" can't be used: a name has only a-z, 0-9 and -, starts ` +
            'with a letter or digit, and has at most 64 characters.']);
      }
    }
    const row = single.find((one) => one.role === `agents/${role}`);
    return row ? row.agent : fallback;
  }

  // sessionWorkflow returns the workflow of the session, qory.workflow.name of the
  // inputs.json in the harness home of the plugin of io, which no argument of a call sets, or
  // null with no home, with an inputs.json that cannot be read, or with no such name, as
  // outside a run and with a qory that writes no qory.workflow.
  function sessionWorkflow(io) {
    const home = homeOf(io.plugin);
    if (!home) return null;
    try {
      const { name } = JSON.parse(fs.readFileSync(path.join(home, 'inputs.json'), 'utf8'))
        .qory.workflow;
      return typeof name === 'string' ? name : null;
    } catch {
      return null;
    }
  }

  return { READ, agentOf, homeOf, sessionWorkflow };
};
