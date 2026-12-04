# Engineering Principles

🇬🇧 English | [🇹🇷 Türkçe](engineering-principles.tr.md)

The other docs in this repo say *what* to do in code. This one says *how* I approach the work: how I design, how I make decisions, and how I want a team to behave when things go well and when they go wrong. Some of it is not technical at all. I kept those parts on purpose, because over the years they mattered as much to the outcome of a project, and to my own growth, as any framework choice.

## Quick checklist

- [ ] I understand the problem and the domain before I write code.
- [ ] I design from the user's point of view, not from the database or the framework.
- [ ] I make things simpler by removing, not by adding layers.
- [ ] For anything irreversible, I slow down, ask for time and consider alternatives.
- [ ] Every decision and status change is written down, with an owner.
- [ ] When something breaks, the first move is to help the team, not to find someone to blame.
- [ ] I say my goals out loud to my manager, regularly.

## Design

**Design the system from the user's eyes.** I start with what the user is trying to do and what they see when it works and when it fails: the screen, the error message, how long they wait, what happens if they click twice. Tables, classes and endpoints follow from that. A technically clean design that is confusing to use is still a bad design.

**Simplicity comes from reduction.** Beauty is in simplicity, and simplicity is reached by taking things away: one fewer layer, one fewer abstraction, one fewer configuration option, one fewer service. I do not add an interface with a single implementation, a generic framework for a problem that happens once, or a message broker when a scheduled job in the same app is enough. Every extra piece has to earn its place. The concrete code-level limits (class and method size, parameter count, guard clauses) are in [../backend/code-structure.md](../backend/code-structure.md).

**Do not rush irreversible operations.** Deleting data, a bulk update, a destructive migration, sending a message to thousands of users, a public API change: these cannot be taken back. For these I ask for time instead of acting under pressure, think through alternatives (soft delete, a dry run, a backup first, a staged rollout), and build a confirmation or two-step flow for users who trigger them. "We need it in an hour" is rarely true for something that cannot be undone.

**Domain knowledge is as important as technology.** Knowing how the business actually works (how attendance is taken, how an invoice is corrected, what an accountant expects at month end) prevents more bugs than any library. I do not write code for a problem I do not understand yet. I ask the people who do the work, read the existing process, and write down the rules before I model them.

## Decisions and documentation

**Every status and decision is written down.** Who decided what, when and why; who owns a task; what state a piece of work is in. A decision made in a hallway or a call does not exist until it is written in the ticket, the doc or the decision record. This is not bureaucracy: it makes responsibility clear, saves the same discussion from happening again, and protects everyone when someone later asks "why is it like this?".

**A task is not even half done until I have the information.** Before estimating or building, I learn: the requirement, the edge cases, the existing system, the constraints. Starting to code without that feels fast but usually means building the wrong thing and doing it twice. Gathering information is part of the work, not a delay before it.

## When things go wrong

**Support the team first; do not look for someone to blame.** When production breaks, the first reflex is to help fix it and protect the users. Who caused it is the least useful question in that moment, and asking it makes people hide mistakes next time. After the fix, we look at what in the process allowed it and change that.

**Be humble when debugging.** Sometimes the problem is not in the code at all. Before rewriting a module, I check the boring things: the cable, the USB port, the network, the config of the environment, the version actually deployed, the clock. Swapping a cable or a USB port is a real debugging step, not a joke. Assuming my code is right and the world is wrong is how a short problem becomes a long one.

## Career and growth

**Be demanding about your goals.** If I want a promotion or a permanent internal position, I say it to my manager clearly and keep saying it, not once a year. Nobody can support a goal they do not know about, and doing good work quietly is not the same as being seen. Asking is part of the job.

**Practice makes perfect.** Skill comes from repetition: building, breaking, reading other people's code, doing the same kind of task until it is easy.

**The way to achieve the impossible is often to change the conditions.** When a goal looks impossible under the current constraints, I question the constraints instead of pushing harder against them: a different scope, a different deadline, a different team setup, a different tool, a different place to work. Many "impossible" things become ordinary once one condition changes.

## Related

- [../backend/code-structure.md](../backend/code-structure.md): code-level limits and the simplicity rules applied to layers
- [../architecture/technology-selection/messaging.md](../architecture/technology-selection/messaging.md): choosing the simplest technology that fits
