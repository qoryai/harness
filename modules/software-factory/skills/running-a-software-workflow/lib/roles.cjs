// The agent that fills a role of one agent, as roles.json of the harness home binds it. qory
// writes that file at the compose, and a checkout or a stack may bind a role to another agent.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The words that start the line of a failure to read roles.json.
const COMPOSE = 'Compose the harness with qory again';

module.exports = (lib) => {
  const { Missing, NAME, isObject } = lib;

  // homeOf returns the harness home for place, a Context or { env }, or null. end --offline
  // runs from <home>/modules/core after the session and reads no variable for this, so a
  // Context of it (offline set) takes the folder two above its plugin folder. Every other
  // place takes QORY_HARNESS_HOME: of place.env when given, else of this process, because a
  // Context of a check in a session has no environment.
  function homeOf(place) {
    if (place.offline) return place.plugin ? path.resolve(place.plugin, '..', '..') : null;
    const env = place.env || process.env;
    return env.QORY_HARNESS_HOME || null;
  }

  // agentOf returns the agent of role, such as planner, in <home>/roles.json: the agent of
  // the row whose role is agents/<role> and that is no member of a group. It returns
  // fallback, the agent of software-factory, when home is null, the home has no roles.json,
  // or the file has no such row. A roles.json that cannot be read, is not valid JSON or is in
  // another form throws a Missing.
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
    const row = data.roles.find((one) => isObject(one) && one.role === `agents/${role}` &&
      one.group !== true);
    if (!row) return fallback;
    if (typeof row.agent !== 'string' || !NAME.test(row.agent)) {
      throw new Missing(`${COMPOSE}: a row of roles.json has no agent name.`,
        [`The row of agents/${role} in ${file} has no agent name.`]);
    }
    return row.agent;
  }

  return { agentOf, homeOf };
};
