---
id: "dsbot-source-product"
type: "guide"
title: "DS Bot Product Context"
status: "draft"
parent: "dsbot-docs-index"
---
# DS Bot Product Context

## Register

product

Source: [Plugin and host](specs/goal-and-requirements.md#插件与宿主) and [project overview](specs/architecture.md#项目运行边界): a working team interface hosted by DSH Desktop or Web, not a marketing surface.

## Users

People who chat with one Bot or coordinate a persistent team with clear roles, and need to see who is doing what. Sources: [What DS Bot is](specs/goal-and-requirements.md#ds-bot-是什么), [core requirements](specs/goal-and-requirements.md#十条核心要求).

## Product Purpose

Provide a persistent team of independent Bots, with long-term memory, group collaboration, and checkable results using public DSH plugin APIs. Sources: [vision](specs/goal-and-requirements.md#ds-bot-是什么), [requirements](specs/goal-and-requirements.md#十条核心要求), [project overview](specs/architecture.md#项目运行边界).

## Brand Personality

Reliable, polished, quiet: act on evidence, provide a polished interface with smooth motion, and remain still without user action or state changes. These descriptions summarize explicit requirements, not a new brand direction. Sources: [requirements 2 and 8](specs/goal-and-requirements.md#十条核心要求), [UI principles](specs/design-ui.md#1-设计原则).

## Anti-references

Do not copy other products' interface code, icons or graphics; do not expose development discussions or speculative plans as interface copy. Preserve the existing visual system instead of redesigning it. Sources: [UI usage rules](specs/design-ui.md#0-怎么用这份标准), [copy](specs/design-ui.md#11-文案), [hard rules](specs/development.md#最重要的规则).

## Design Principles

- Correct Bot behavior comes first; results must be verifiable. Source: [trade-offs](specs/goal-and-requirements.md#共同规则与取舍原则).
- Keep team data on the user's computer. Source: [trade-offs](specs/goal-and-requirements.md#共同规则与取舍原则).
- Done means tested, with actual interface inspection for UI changes. Source: [trade-offs](specs/goal-and-requirements.md#共同规则与取舍原则).
- Preserve the established UI, communicate only information users need, and keep source copy English with runtime translations. Sources: [UI usage](specs/design-ui.md#0-怎么用这份标准), [copy](specs/design-ui.md#11-文案).

## Accessibility & Inclusion

Maintain keyboard operation, visual-order tab navigation, Escape dismissal, appropriate ARIA labels and roles, visible focus rings, theme-derived contrast colors, and reduced-motion behavior. The cited standard does not specify a WCAG conformance level; this document does not invent one. Source: [accessibility](specs/design-ui.md#12-可访问性).
