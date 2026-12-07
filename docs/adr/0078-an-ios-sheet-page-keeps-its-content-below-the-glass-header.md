---
status: proposed
---

# An iOS sheet page keeps its content below the glass header

Proposed, pending Milad's approval.

On iOS 26 a sheet page's header is Liquid Glass, and the kit lays the page's content under it so rows scroll on behind the glass. The sheet's own scroller starts its content below the header. A page that brings its own scroller, such as the Agent Feed or a Shell's output, had nothing to step its first content down. Text above that scroller, such as the Agent Feed's model and tokens line, sat at the sheet's top-left edge, level with the grabber and clipped by the rounded corner.

## Decision

- **A sheet page that brings its own scroller keeps its content below the header by default.** Nothing at the top of a page can sit under the header or beside the grabber.
- **A kit scroller whose top is the page's top takes the header back.** The kit List, ScrollView and Feed, and a page's FieldGroup, measure themselves against the page. When nothing sits above them, the page lays its content under the glass again and they scroll on behind it, as before.
- **The kit applies this, not each screen.** `keepsHeaderInset` still pins a page below the header whatever it holds.
- **Text that leads a page, such as the Agent Feed's model and tokens line, is ordinary content.** It sits below the header, padded like the rest of the page. The kit has no sheet subtitle; a designed one would be separate work.

## Considered Options

- **Always keep content below the header.** Rejected: lists such as Agents and Background Tasks would no longer scroll under the glass.
- **Pad the page's top by the header's height and keep the header floating.** Rejected: each scroller would then have to ignore the header so it isn't counted twice.

## Consequences

- Android and the web already lay the header out above the content, so they don't change.
- A scroller that isn't one of the kit's keeps its page below the header. To scroll under the glass, it has to draw through the kit's scroll frame.
