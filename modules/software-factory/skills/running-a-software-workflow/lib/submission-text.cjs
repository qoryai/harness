// The rules of the text of a pull request that the type pull-request and the verb report-build
// share: the characters of a title that qory drops, and the forms of a secret that no text
// contains: the key shapes and the private key of the scan for keys (lib/secrets.cjs). The
// parts of the text are the writer's: no script reads them.
'use strict';

const TITLE_REFUSED = require('./refused.cjs');
const secrets = require('./secrets.cjs');

module.exports = () => {
  // titleFindings returns the finding of a title that has such a character, with its code
  // point in the fix, or none. where is the words for the title in the fix.
  function titleFindings(title, where) {
    const refused = TITLE_REFUSED.exec(title);
    if (!refused) return [];
    const code = refused[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    return [`Remove U+${code} from ${where}.\nqory drops the whole text when its title has a ` +
      'control, invisible or separator character.'];
  }

  // secretFindings returns one finding for each member of parts, { title, text },
  // that has the form of a secret, with the key shapes of env. place(member) is the words for
  // the member in the fix, which fitKind of lib/secrets.cjs keeps within 100 characters. When
  // the key shapes of env cannot be read, it returns one finding, their fix and its cause.
  function secretFindings(parts, place, env) {
    const out = [];
    for (const member of ['title', 'text']) {
      if (typeof parts[member] !== 'string') continue;
      const { kind, problem } = secrets.keyKind(parts[member], env);
      if (problem) return [problem.join('\n')];
      if (kind) out.push(secrets.fitKind((one) => `Remove ${one} from ${place(member)}.`, kind));
    }
    return out;
  }

  return { secretFindings, titleFindings };
};
