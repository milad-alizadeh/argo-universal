import { Button } from '@repo/kit/primitives/actions/button';
import { AgentLogo } from '@repo/kit/primitives/content/agent-logo';
import { Icon } from '@repo/kit/primitives/content/icon';
import { Text } from '@repo/kit/primitives/content/text';
import { useCentresOverlays } from '@repo/kit/primitives/overlays/centred-overlay';
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@repo/kit/primitives/overlays/dialog';
import { ProgressBar } from '@repo/kit/primitives/status/progress-bar';
import { SelectedCheck } from '@repo/kit/primitives/status/selected-check';
import { cn } from '@repo/kit/utils';
import type { ReactElement } from 'react';
import { Pressable, View } from 'react-native';
import {
  type AgentStanding,
  canTakeHandoff,
  handoffHandover,
  type HandoffAgent,
} from '../../utils/handoff-agents';
import { fullPercent } from '../../utils/usage-limit-rows';

export type HandoffDialogProps = {
  open: boolean;
  // Every Installed Agent, the Session's own among them.
  agents: readonly HandoffAgent[];
  // The Agent the Handoff starts; none while no Agent has credit.
  selected?: string;
  // The Session's own Agent: whether it can still write a summary decides what the new Agent reads.
  source: { name: string; standing: AgentStanding };
  // The Handoff is running: a summary Turn, or the transcript being written.
  pending: boolean;
  // A Turn runs in the Session, so Handoff waits for it to end.
  turnRunning?: boolean;
  onSelect: (agent: string) => void;
  onHandoff: () => void;
  // Cancel, Escape, the backdrop or a swipe.
  onClose: () => void;
};

const copy = {
  title: 'Handoff to another Agent',
  description: 'A new Session continues the work in this Checkout.',
  agents: 'Agents',
  cancel: 'Cancel',
};

export function HandoffDialog(props: HandoffDialogProps): ReactElement {
  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent accessibilityLabel={copy.title} size="md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <AgentChoices {...props} />
        <Handover {...props} />
        <Actions {...props} />
      </DialogContent>
    </Dialog>
  );
}

const selectedAgent = ({
  agents,
  selected,
}: HandoffDialogProps): HandoffAgent | undefined =>
  agents.find(({ id }) => id === selected);

// One row per Installed Agent: logo, name and usage on a line, the usage bar under them, the check in a fixed slot.
function AgentChoices(props: HandoffDialogProps): ReactElement {
  return (
    <View role="radiogroup" accessibilityLabel={copy.agents} className="gap-1">
      {props.agents.map((agent) => (
        <AgentRow
          key={agent.id}
          agent={agent}
          selected={agent.id === props.selected}
          onSelect={props.onSelect}
        />
      ))}
    </View>
  );
}

const agentTitle = ({ name, current }: HandoffAgent): string =>
  current ? `${name} · this Agent` : name;

function usageText({ exhausted, usedPercent, resets }: AgentStanding): string {
  if (exhausted) return resets ? `Limit reached · ${resets}` : 'Limit reached';

  return usedPercent === undefined ? 'Usage unknown' : `${usedPercent}% used`;
}

function UsageBar({ standing }: { standing: AgentStanding }): ReactElement {
  if (standing.usedPercent === undefined) return <View className="h-1" />;

  return (
    <ProgressBar
      value={standing.usedPercent / fullPercent}
      tone={standing.exhausted ? 'warning' : 'neutral'}
      accessibilityLabel={usageText(standing)}
    />
  );
}

const rowClass = (selected: boolean, disabled: boolean): string =>
  cn(
    'flex-row items-start gap-3 rounded-lg px-3 py-2.5 web:outline-none',
    selected
      ? 'bg-muted'
      : 'web:hover:bg-muted/60 web:focus-visible:bg-muted/60',
    disabled && 'opacity-50',
  );

type AgentRowProps = {
  agent: HandoffAgent;
  selected: boolean;
  onSelect: (agent: string) => void;
};

function AgentRow({ agent, selected, onSelect }: AgentRowProps): ReactElement {
  const disabled = !canTakeHandoff(agent);

  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      accessibilityLabel={`${agentTitle(agent)}, ${usageText(agent.standing)}`}
      onPress={() => onSelect(agent.id)}
      className={rowClass(selected, disabled)}
    >
      <View className="h-6 justify-center wide-type:h-5">
        <AgentLogo logo={agent.icon ?? ''} label={agent.name} size="md" />
      </View>
      <View className="min-w-0 flex-1 gap-1.5">
        <View className="flex-row items-center justify-between gap-3">
          <View className="min-w-0 shrink">
            <Text numberOfLines={1}>{agentTitle(agent)}</Text>
          </View>
          <Text numberOfLines={1} tone="muted">
            {usageText(agent.standing)}
          </Text>
        </View>
        <UsageBar standing={agent.standing} />
      </View>
      <View className="h-6 w-4 items-center justify-center wide-type:h-5">
        {selected && <SelectedCheck />}
      </View>
    </Pressable>
  );
}

/*
 * What the new Agent reads, said before it starts: a summary costs the Session's own Agent one Turn; the whole
 * Session, for an Agent whose limit is spent, costs the new Agent more of its limit.
 */
function Handover(props: HandoffDialogProps): ReactElement | null {
  const target = selectedAgent(props);

  if (!target) return null;

  if (props.turnRunning)
    return (
      <HandoverLine icon="warning" tone="warning">
        <Text>{turnRunningText}</Text>
      </HandoverLine>
    );

  const { name: source } = props.source;

  if (handoffHandover(props.source.standing) === 'summary')
    return (
      <HandoverLine icon="file-text">
        <Text>
          {target.current
            ? `${source} writes a summary first, and a fresh Session continues from it.`
            : `${source} writes a summary first, and ${target.name} continues from it.`}
        </Text>
      </HandoverLine>
    );

  return (
    <HandoverLine icon="warning" tone="warning">
      <Text role={'heading'}>{`${target.name} reads the whole Session`}</Text>
      <Text tone="muted">
        {transcriptCost(source, target.name, props.source.standing.resets)}
      </Text>
    </HandoverLine>
  );
}

// "Claude can't write a summary until its limit resets in 2h 14m. …"
const turnRunningText =
  'A Turn is running. Stop it or wait for it to end before handing off.';

function transcriptCost(
  source: string,
  target: string,
  resets: string | undefined,
): string {
  const until = resets
    ? `until its limit ${resets.toLowerCase()}`
    : 'while its limit is spent';

  return `${source} can't write a summary ${until}. Reading the whole Session uses more of ${target}'s limit.`;
}

function HandoverLine({
  icon,
  tone,
  children,
}: {
  icon: 'file-text' | 'warning';
  tone?: 'warning';
  children: React.ReactNode;
}): ReactElement {
  return (
    <View
      accessibilityRole="summary"
      className="flex-row items-start gap-2.5 rounded-lg bg-muted px-3.5 py-3"
    >
      <View className="h-6 justify-center wide-type:h-5">
        <Icon name={icon} tone={tone ?? 'muted'} />
      </View>
      <View className="min-w-0 shrink gap-0.5">{children}</View>
    </View>
  );
}

// A centred dialog lines Cancel and Handoff up; a sheet stacks them, Handoff filling the width.
function Actions(props: HandoffDialogProps): ReactElement {
  const narrow = !useCentresOverlays();
  const target = selectedAgent(props);

  return (
    <DialogFooter>
      <DialogCancel label={copy.cancel} />
      <Button
        fullWidth={narrow}
        label={target ? `Handoff to ${target.name}` : 'Handoff'}
        disabled={!target || props.pending || props.turnRunning}
        onPress={props.onHandoff}
      />
    </DialogFooter>
  );
}
