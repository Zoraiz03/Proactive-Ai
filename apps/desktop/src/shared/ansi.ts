export const stripAnsi = (value: string) =>
  // eslint-disable-next-line no-control-regex
  value.replace(/\u001b(?:\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])/g, "").replace(/\r\n/g, "\n").replace(/\r/g, "");
