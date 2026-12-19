// The commands React sent each view, numbered so that Android runs each one once.
const commands = new Map();

let issued = 0;

// A native component's command, as its Codegen Commands object offers it.
export const command =
  (name, show) =>
  ({ tag }, ...args) => {
    const sent = commands.get(tag) ?? [];

    sent.push([++issued, name, args]);
    commands.set(tag, sent.slice(-8));
    console.error('source view command', name, tag);
    show();
  };

export const commandsFor = (tag) => commands.get(tag);
