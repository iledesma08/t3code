// \t, \n and \r stay: they are part of ordinary command output.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/**
 * Stored text can hold raw terminal bytes. DEL next to a character JSON escapes made Claude Code
 * send a truncated request (anthropics/claude-code#94055). Replaced, not dropped: dropping shifts
 * page offsets, can leave a title blank, and can join text into a slash command.
 */
export const replaceControlCharacters = (text: string): string =>
  text.replace(CONTROL_CHARACTERS, "\ufffd");
