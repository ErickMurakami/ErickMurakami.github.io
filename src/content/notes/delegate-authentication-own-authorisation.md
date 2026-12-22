---
title: "Delegate Authentication, Own Authorisation"
description: "Let an OIDC provider prove who the user is, keep permissions in your own database, and know when a Quarkus identity augmentor is enough."
date: 2026-12-22
category: "Security"
draft: false
localOnly: false
---

[Leia em português](/pt/blog/delegate-authentication-own-authorisation/).

## Two questions behind one login button

Imagine a household finance application. Ana signs in with Google and opens the shared expenses. Two questions have been answered by the time the list appears: is this really Ana, and may Ana see this household's expenses?

Google can answer the first. It has no idea what a household is, that Ana owns one, or that her brother was removed from it yesterday. Those facts live in my system, so the second answer has to come from there too.

**Delegate authentication** to an OpenID Connect provider. **Own authorisation** in your database. I use this pattern in a personal project. The login itself is the easy part; the decisions worth discussing are where permissions should live, and whether you need to issue a token of your own.

## Delegate authentication

Building password authentication means owning password storage, resets, multi-factor authentication, credential-stuffing defences and account recovery. None of that makes a finance application better at finance. An OIDC provider already does it, and does it full time.

What comes back is an ID token: a signed statement that a given subject authenticated with that provider, issued for a specific audience. That audience is your application. Once the signature, issuer, audience and expiry are validated, you have proof of identity.

That is all you have. An ID token says nothing about roles in your domain, and [OpenID Connect](https://openid.net/specs/openid-connect-core-1_0.html) does not intend it as a credential for calling APIs. Forwarding it as a general-purpose access token is an anti-pattern: its audience is the client that requested the login, not whichever service happens to receive it.

In Quarkus, the comfortable arrangement is to let the backend be that client. It runs the authorisation code flow, validates the ID token issued to it and keeps the login in an encrypted cookie. If a separate frontend must call the API with a bearer token, use a provider that can issue access tokens for your API as audience. Google's own access tokens are meant for Google's APIs.

I use "provider token" below for whichever of these your application legitimately accepts.

## Own authorisation

The provider gives you a stable identifier, the `sub` claim. Your database gives it meaning:

```text
app_users
├── id
├── provider_sub   (unique)
└── active

app_user_roles
├── app_user_id
└── role
```

Key the user by `sub`, not by email. Google [documents](https://developers.google.com/identity/openid-connect/openid-connect) the subject as unique and never reused, and warns against using the email as an identifier. If you may add a second provider, store the issuer beside the subject: uniqueness only holds within one issuer.

Membership, roles and the active flag are now ordinary data. An administrator changes a row, and the provider never needs to know.

## The mechanism: `SecurityIdentityAugmentor`

Quarkus validates the provider token and builds a `SecurityIdentity`. Before that identity reaches your endpoint, every `SecurityIdentityAugmentor` has a chance to enrich it. That is the seam between the two halves:

```java
@ApplicationScoped
public class AppUserIdentityAugmentor implements SecurityIdentityAugmentor {
    @Inject AppUserRepository appUserRepository;

    @Override
    public Uni<SecurityIdentity> augment(SecurityIdentity identity,
                                         AuthenticationRequestContext context) {
        if (identity.isAnonymous()) {
            return Uni.createFrom().item(identity);
        }
        return context.runBlocking(() -> {
            var user = appUserRepository.findByProviderSub(identity.getPrincipal().getName());
            if (user == null) {
                return identity; // authenticated, but no roles: fail closed
            }
            var builder = QuarkusSecurityIdentity.builder(identity);
            user.getRoles().forEach(role -> builder.addRole(role.name()));
            return builder.build();
        });
    }
}
```

The token never changes. The identity derived from it is rebuilt on each request, so `@RolesAllowed("MEMBER")` checks what the database says now, not what was true at login.

<a class="article-diagram" href="/articles/oidc-authorisation/request-sequence-en.svg"><img src="/articles/oidc-authorisation/request-sequence-en.svg" alt="Sequence diagram: the user signs in with the OIDC provider, the API validates the token, and the augmentor looks up the subject in the database. On first login there is no row, so the identity has no roles and the provisioning endpoint creates the user. For a known user, the roles are added and the request is authorised." loading="lazy" width="900" height="1150" /></a>

*The provider takes part in the login. Every later decision is made between the API and its own database.*

### Three details that matter

**Why `runBlocking`.** `augment` returns a `Uni` and may be called on an event-loop thread, while a JDBC-backed repository blocks. `context.runBlocking` moves the lookup to a worker thread, so a slow query does not stall unrelated requests.

**Why unknown users get no roles.** Returning the identity unchanged leaves the user authenticated without any permission from your database, so every `@RolesAllowed` endpoint answers 403. This only fails closed if endpoints do ask for a role: `@Authenticated` alone would let that user in. Reserve it for the provisioning endpoint.

**What `getName()` returns.** This one is easy to miss. The principal name depends on configuration, and the Quarkus preset for Google uses the `name` claim, which is a display name. The lookup needs the subject:

```properties
quarkus.oidc.provider=google
quarkus.oidc.token.principal-claim=sub
```

The repository carries the last two rules: inactive users are not found, and roles are loaded with the user.

```java
@ActivateRequestContext
public AppUser findByProviderSub(String providerSub) {
    return find("""
            select u from AppUser u left join fetch u.roles
            where u.providerSub = ?1 and u.active = true
            """, providerSub)
        .singleResultOptional()
        .orElse(null);
}
```

Quarkus does not activate the CDI request context during augmentation by default, and Hibernate ORM needs one. The [security customisation guide](https://quarkus.io/guides/security-customization) covers this. The fetch join avoids touching a lazy collection after the persistence context has closed.

### First login provisions, later logins retrieve

Someone has to create that row. A small authenticated endpoint can do it on first login: if the subject is unknown, insert the user with minimal defaults; otherwise, return the existing one.

It must never recreate or reset. A returning user keeps their roles and stays deactivated if they were deactivated, so this endpoint has to look up inactive users as well. The unique constraint on `provider_sub` settles the case where two first requests arrive together.

Provisioning is not approval either. A new user may own a new household, but joining an existing one should require an invitation.

## Permissions in the token or in the database?

The alternative is to put roles inside a token. The usual first objection is about forgery, and it is the wrong worry. Three different attacks tend to get mixed up:

- **Forging:** editing a claim from `MEMBER` to `OWNER` invalidates the signature. A server that verifies signatures properly rejects it.
- **Cracking:** recovering the signing key would allow valid tokens to be minted. With modern algorithms and a well-protected key, this is not the realistic path. A weak shared secret or a leaked key is.
- **Stealing:** copying a valid token requires breaking nothing. Until it expires, it works for whoever holds it. Short lifetimes, TLS and careful storage limit the damage.

The real problem with permissions baked into a token is **staleness**. Remove someone from a household at 10:00, and a token issued at 09:55 with a one-hour lifetime still says `MEMBER` until 10:55. Grants have the same delay in the other direction: the user has the permission, but not yet in the token.

Forcing a reissue whenever a permission changes is an anti-pattern. It couples every administrative action to every active client, and the old token stays valid unless you also add a denylist. At that point you are checking server-side state on each request anyway.

The augmentor gives you freshness without minting a token. Its price is one database lookup per authenticated request.

## Caching the augmentor

For most small and medium APIs, an indexed lookup by `provider_sub` is modest beside the queries the endpoint runs anyway. Measure before caching. If it does show up, cache the roles per user:

```java
@CacheResult(cacheName = "app-user-roles")
public Set<String> rolesFor(String providerSub) {
    var user = appUserRepository.findByProviderSub(providerSub);
    return user == null
        ? Set.of()
        : user.getRoles().stream().map(Role::name).collect(Collectors.toUnmodifiableSet());
}
```

The augmentor would then call this method, on a separate bean, instead of the repository. Cache the roles, not the whole `SecurityIdentity`: the identity carries the credential and attributes of one particular request, and should not outlive it.

There are two ways to keep the cache honest:

- **Evict on change.** Invalidate the entry when a role, membership or active flag changes, after the transaction commits. Provisioning counts as a change, since an empty set may already be cached for that subject.
- **Use a short TTL.** With 30 to 60 seconds, you accept that a revocation bites within a minute.

Eviction is easy on one node and hard on many. The default [Quarkus cache](https://quarkus.io/guides/cache) is local to each instance, so evicting on one leaves the others serving stale roles until their TTL expires. Fixing that takes pub/sub or a shared cache, which is new infrastructure to operate. I would start with no cache, move to a short TTL, and add distributed eviction only if a minute of staleness is unacceptable.

## Which option, and when?

All three options delegate authentication. They differ in how much you take on afterwards.

| | Provider token only | Provider token + augmentor | Your own internal token |
| --- | --- | --- | --- |
| Fits when | Tiny authenticated surface, few checks | Real endpoints with your own roles | You need to own the session |
| Permissions live in | A few explicit checks in code | Your database, read per request | Your database, optionally copied into short-lived claims |
| Permission changes apply | When the check runs | On the next request, or after the cache TTL | On reissue, unless you still check the database |
| You operate | Token validation | A lookup, perhaps a cache | Signing keys, rotation, refresh and revocation |
| Move on when | Role checks start repeating across endpoints | One of the session needs below appears | — |

### Provider token only

This is reasonable when the authenticated surface is tiny, such as a login or provisioning endpoint, and there are few authorisation checks. Building your own token at this stage is over-engineering. The signal to move on is the same "load the user, check the role" code appearing in a third endpoint.

### Provider token and identity augmentor

This is reasonable once you have real resource endpoints, your own roles and membership, and want fresh authorisation without owning a session. I consider it the sweet spot for most small and medium Quarkus APIs.

Its limit is worth knowing. Deactivating a user blocks them on their next uncached request, but that is an account decision. It does not let you end one stolen session and leave the user's others alone.

### Your own internal token

This becomes necessary when the session itself has to be yours:

- revoking a session, or logging out everywhere;
- accepting a second identity provider behind one internal identity;
- controlling the refresh lifecycle for mobile or offline clients;
- carrying claims only you know to downstream services;
- giving other services portable proof they can trust without calling the provider or your database.

You still delegate authentication: the provider token is exchanged for yours at login. But you now run an issuer, with keys to protect, refresh tokens to rotate and revocation state to store. The signature alone does not give you logout. The session records behind it do.

## Three objections

**Why not just use Google's token for everything?** Because it answers only one question. It identifies the user to your application; it cannot say who belongs to a household, and it should not travel between your services as if it had been issued for them.

**Isn't a database check on every request slow?** It is a cost, usually a small one: one indexed read in a request that will probably run several more. When measurements say otherwise, a short TTL removes most of it, at a price in staleness you can state in seconds.

**Can't someone forge permissions into the token?** Not without the signing key. With the augmentor, there are also no application permissions in the token to forge. A stolen token remains a risk in every option, and it acts with whatever the user may do at that moment.

## The token is a courier

A token is a short-lived courier. It carries a statement from one place to another and then expires. It is not the source of truth, and most of the trouble described here starts when it is treated as one.

So I would not begin by issuing tokens. The augmentor lets you own authorisation today, with one class and one query. Your own token is for the day you need to own the session as well, and that day usually announces itself with a concrete requirement.

Which requirement made you start issuing your own tokens, or convinced you not to?
