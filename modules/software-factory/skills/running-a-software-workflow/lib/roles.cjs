// The agent that fills a role of one agent, as roles.json of the harness home binds it. qory
// writes that file at the compose, and a checkout or a stack may bind a role to another agent.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The words that start the line of a failure to read roles.json.
const COMPOSE = 'Compose the harness with qory again';

module.exports = (lib) => {
  const { Missing, NAME, isObject } = lib;

  // agentOf returns the agent of role, such as planner, in roles.json of the harness home that
  // env.QORY_HARNESS_HOME is set to: the agent of the row whose role is agents/<role> and
  // that is no member of a group. It returns fallback, the agent of software-factory, when
  // QORY_HARNESS_HOME is not set, the home has no roles.json, or the file has no such row. A
  // roles.json that cannot be read or is in another form throws a Missing.
  function agentOf(env, role, fallback) {
    const home = env && env.QORY_HARNESS_HOME;
    if (!home) return fallback;
    const file = path.join(home, 'roles.json');
    if (!fs.existsSync(file)) return fallback;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Missing(`${COMPOSE}: roles.json cannot be read as JSON.`,
        [`${file} cannot be read or does not parse.`]);
    }
    if (!isObject(data) || !Array.isArray(data.roles)) {
      throw new Missing(`${COMPOSE}: roles.json is not in the form qory writes.`,
        [`${file} has no list roles.`]);
    }
    const row = data.roles.find((one) => isObject(one) && one.role === `agents/${role}` &&
      one.group !== true);
    if (!row) return fallback;
    if (typeof row.agent !== 'string' || !NAME.test(row.agent)) {
      throw new Missing(`${COMPOSE}: a row of roles.json has no agent name.`,
        [`The row of agents/${role} in ${file} has no agent name.`]);
    }
    return row.agent;
  }

  return { agentOf };
};
