// The agent that fills a role of one agent, as roles.json of the harness home binds it. qory
// writes that file at the compose, and a checkout or a stack may bind a role to another agent.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The words that start the line of a failure to read roles.json.
const COMPOSE = 'Compose the harness with qory again';
// The roles whose agent the checks read: planner and check-writer in lib/blocked-criterion.cjs,
// spec-review in types/spec.cjs. The report of such an agent is .reports/<agent>-<n>.md, so
// its name needs the form of NAME, while qory allows more, such as a dot.
const READ = new Set(['agents/planner', 'agents/check-writer', 'agents/spec-review']);

module.exports = (lib) => {
  const { Missing, NAME, isObject, plainLine, pluginHome } = lib;

  // envHome returns QORY_HARNESS_HOME of env when it is an absolute path, else null, also
  // when env is left out. A relative value is ignored, because the hook and the check could
  // resolve it against different folders.
  function envHome(env) {
    const home = env && env.QORY_HARNESS_HOME;
    return home && path.isAbsolute(home) ? home : null;
  }

  // homeOf returns the harness home of context, a Context, or null. end --offline runs after
  // the session and reads no variable for this, so a Context of it (offline set) takes the
  // home of its plugin folder, as pluginHome reads it. A check in a session takes the
  // variable of this process, because a Context has no environment.
  function homeOf(context) {
    if (context.offline) return context.plugin ? pluginHome(context.plugin) : null;
    return envHome(process.env);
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

  return { READ, agentOf, envHome, homeOf };
};
