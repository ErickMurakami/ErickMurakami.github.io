---
title: "Beyond the Code: How Java Communities Are Shaping Me as a Software Engineer"
description: "On shared knowledge, technical maturity, open source and finding direction in the Java ecosystem."
date: 2026-12-01
category: "Community"
draft: false
localOnly: false
socialImage: "/articles/java-communities/social-card-en.png"
socialImageAlt: "Article card: Beyond the Code: How Java Communities Are Shaping Me as a Software Engineer. Java Noroeste and Quarkus Club linked together."
---

[Leia em português](/pt/blog/growth-through-java-communities/).

## Progress that is hard to see

When most of your learning happens alone, progress is difficult to measure. I read documentation, build side projects and work through problems on backend systems. From the inside, though, it rarely feels like movement: each new topic exposes several others I have not studied yet.

The most reliable way I have found to see that progress has been other engineers. Explaining a design choice to someone who would have made a different one, or hearing how a more experienced developer reasons about a problem I have also faced, shows me how far I have come. It also makes it quite clear how much further there is to go.

That is the distinction this article is about. Acquiring knowledge is one thing. Developing the maturity and judgement to apply it well is another, and it seems to develop most once you stop learning in isolation. Two communities have shaped this for me: Java Noroeste and Quarkus Club.

## Java Noroeste and the value of explaining things

[Java Noroeste](https://javanoroeste.com.br/) is a Java User Group founded in 2004 in Votuporanga, with the aim of spreading Java across the north-west of São Paulo state. Its annual Java Day events bring together developers from different backgrounds and at very different stages of their careers.

![Java Noroeste logo, an orange fox mascot beside the words "Java Noroeste" and the tagline "Qual legado você quer deixar?", set against a dark desk with a code editor, a Java mug and books.](/articles/java-communities/java-noroeste-banner.jpg)

That mix is what makes the events valuable to me. The same question about a framework or an architectural decision receives very different answers depending on who is answering, and hearing them side by side is more instructive than any single one.

### Preparing a talk

At Java Day 2025, I co-presented [Practical LangChain4j with Quarkus](/about/#talks) alongside [Davi](https://github.com/Davi-Massaru). Preparing a talk demands a different kind of understanding from using a technology day to day. At work, if something runs, I do not always need to articulate why it does.

Presenting removes that comfort. Every example invites the question of why it is done this way, and an honest answer often means revisiting parts of the subject I had been using without examining closely. Preparing with someone else adds another layer, since two people have to agree on what matters, what to leave out and how to explain it consistently.

### Beyond the presentations

Some of the most useful parts of these events happen between sessions. Conversations during breaks drift towards things that rarely make it onto a slide: why a team decided against an approach, how people choose what to study next, what a role looks like from the inside. That is often where the context behind technical decisions becomes visible.

## Quarkus Club and the details I had stopped examining

[Quarkus Club](https://quarkusclub.github.io/) is a community of developers interested in modern Java, cloud-native architecture and the Quarkus ecosystem. Its Book Club has been reading Joshua Bloch's *Effective Java*, one item per session. Each session comes with a bilingual slide deck and a Quarkus module whose tests back up the claims, all published in the [Book Club repository](https://github.com/quarkusclub/book-club) and on its [GitHub Pages site](https://quarkusclub.github.io/book-club/).

![Quarkus Club logo, Duke wearing a horned helmet with the Quarkus logo on its body beneath the words "Quarkus Club", beside a copy of Effective Java, a Java mug and an equals() method on screen.](/articles/java-communities/quarkus-club-banner.jpg)

The [introduction to the reading](https://quarkusclub.github.io/posts/welcome-to-the-effective-java-book-club/) sums up the book well: it does not teach Java, it assumes you already write it and focuses on how to write it better. That premise is why the reading has been humbling. Most of the topics were not new to me. What discussing them collectively exposed was the distance between being familiar with a rule and understanding its implications.

### `equals()` and `hashCode()`

The [session on the `equals()` contract](https://quarkusclub.github.io/book-club/effective-java/chapter-03/item-10/slides/en.html) is a good example. The contract asks for five properties:

- reflexivity;
- symmetry;
- transitivity;
- consistency;
- `x.equals(null)` returning `false`.

It reads like a formal checklist until the discussion reaches inheritance. There is no way to extend an instantiable class, add a value component and still preserve the contract, short of giving up the benefits of object-oriented abstraction. At that point, favouring composition stops being a stylistic preference and becomes a design decision.

<a class="article-diagram" href="/articles/java-communities/equals-contract-slide-en.png"><img src="/articles/java-communities/equals-contract-slide-en.png" alt="Quarkus Club slide titled 'Reflexive, symmetric, transitive', recapping that reflexivity is hard to break by accident, symmetry needs care when bridging to another type, and transitivity's classic problem is inheritance plus a value component." loading="lazy" width="1280" height="720" /></a>

*A recap slide from the Book Club's [Item 10 deck](https://quarkusclub.github.io/book-club/effective-java/chapter-03/item-10/slides/en.html), reproduced under the Apache License 2.0.*

The [session on `hashCode()`](https://quarkusclub.github.io/book-club/effective-java/chapter-03/item-11/slides/en.html) follows the same pattern. The rule that equal objects must produce equal hash codes is short. Breaking it, however, produces a `HashMap` or `HashSet` that quietly fails to find an object you have just inserted, which is far harder to notice than a compilation error.

<a class="article-diagram" href="/articles/java-communities/hashcode-slide-en.png"><img src="/articles/java-communities/hashcode-slide-en.png" alt="Quarkus Club slide titled 'Equal, but not found', explaining that a hash-based collection uses hashCode before confirming with equals." loading="lazy" width="1280" height="720" /></a>

*From the Book Club's [Item 11 deck](https://quarkusclub.github.io/book-club/effective-java/chapter-03/item-11/slides/en.html).*

### Copying objects

Copying was another case where a vague intuition became a concrete argument. `Cloneable` declares no methods, yet it changes the behaviour of the protected `Object.clone()`. The default copy is shallow, and the mechanism conflicts with `final` fields that refer to mutable objects.

<a class="article-diagram" href="/articles/java-communities/clone-copy-structure.svg"><img src="/articles/java-communities/clone-copy-structure.svg" alt="Diagram comparing super.clone(), where the original and the copy share one elements array, with elements.clone(), where each owns its own array while still sharing the payload references." loading="lazy" width="1100" height="200" /></a>

*Shallow and deeper copies of a stack, from the Book Club's [Item 13 deck](https://quarkusclub.github.io/book-club/effective-java/chapter-03/item-13/slides/en.html).*

Copy constructors and static copy factories are usually clearer alternatives. The same thread leads to defensive copying: a class that accepts or exposes mutable objects may need to copy them, and validate the copies rather than the originals, so that callers cannot alter its internal state afterwards. Preferring immutable types removes much of that burden, which is where these apparently local decisions connect with API design as a whole.

### What changed

What changed is the attention I give to decisions that look too small to matter. An IDE-generated `equals()` now makes me ask whether it reflects the intended semantics of the type. A getter returning an internal collection makes me ask who else might be able to modify it. Code that appears to work correctly is not necessarily robust, intentional or maintainable, and the Book Club has made me more willing to question it.

Sometimes, professional growth is not about learning something entirely new. It is about discovering how much more there is to understand about something you thought you already knew.

## Experience distils knowledge

With roughly two to three years of professional experience, I occasionally wonder whether what I know is sufficient. Time in the industry is easy to count and depth of understanding is not, which makes it tempting to treat the number of years as a verdict.

Conversations within these communities, including with developers such as [Matheus Oliveira](https://github.com/omatheusmesmo), [Matheus Cruz](https://github.com/mathecruz), [Luiz Real](https://github.com/lgsreal) and [Carlos Fernando Gonçalves](https://br.linkedin.com/in/carlos-fernando-goncalves), have gradually changed how I frame that question. Discussing real problems with engineers who have more experience than I do helped me recognise that what I have accumulated is not invalidated by the relatively short time I have spent working professionally.

In some areas, that knowledge needs refining rather than replacing. This is a very different conclusion from dismissing it as insufficient, because it changes what to do next: not simply accumulating more, but applying what I know, testing it against other people's reasoning and noticing where it breaks down.

This is why I have come to think that experience helps distil knowledge. It teaches you:

- when a particular solution fits, and when it does not;
- when an abstraction earns its place, and when it is unnecessary complexity;
- how to weigh trade-offs whose costs only appear months later;
- how to make a reasonable decision with incomplete information.

That judgement cannot be acquired from a book, and a few years have certainly not given me all of it. But I no longer treat my existing knowledge as something to discount until enough time has passed. It is the material that experience works on.

## Turning conversations into direction

These conversations have also helped me identify concrete opportunities for development: relevant certifications, open-source contributions, deeper involvement in the community, and the way meaningful technical work can lead to more recruitment processes and new opportunities.

Some of this is already under way. I am currently preparing for the [AWS Certified Cloud Practitioner](https://aws.amazon.com/certification/certified-cloud-practitioner/) certification. It is a foundational credential rather than a destination, but a useful way to structure cloud concepts that backend work touches constantly.

Other parts are goals rather than achievements. I would like to contribute to [Quarkus](https://github.com/quarkusio/quarkus) and [LangChain4j](https://github.com/langchain4j/langchain4j), two projects that align with technologies I already work with and enjoy. I have not contributed to either yet, and I would rather start by understanding where a contribution would be genuinely useful than by looking for something to add to a profile. More broadly, I want to take part in the Java ecosystem as a participant rather than only as an attendee.

Professional visibility is a legitimate part of this. Contributions, talks and written work make it easier for others to understand what an engineer can do. Visibility pursued for its own sake, however, tends to be thin. The kind worth having emerges from useful contributions, honest learning and collaboration, and that is the order in which I would like to earn it.

## What community has changed

Java Noroeste and Quarkus Club have changed how I understand professional growth. Frameworks, presentations and new contacts are the visible parts of a technical community. Underneath them, it has meant developing engineering judgement, having my assumptions challenged, recognising progress I could not see on my own and understanding more precisely where I can improve.

It has also meant sharing what I know, finding direction and growing alongside engineers whose generosity with their time I have benefited from.

Learning is an individual responsibility, but growth does not have to be a solitary experience.
