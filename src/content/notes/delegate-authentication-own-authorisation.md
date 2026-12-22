---
title: "Delegate Authentication, Own Authorisation"
description: "Let an OIDC provider prove who the user is, keep permissions in your own database, and know when a Quarkus identity augmentor is enough."
date: 2026-12-22
category: "Security"
draft: false
localOnly: false
socialImage: "/articles/oidc-authorisation/social-card-en.png"
socialImageAlt: "Article card: Delegate Authentication, Own Authorisation. An OIDC provider answers who the user is; your database answers what they may do."
---

[Leia em português](/pt/blog/delegate-authentication-own-authorisation/).

## Two questions behind one login button

Imagine a household finance application. Ana signs in with Google and opens the shared expenses. Two questions have been answered by the time the list appears: is this really Ana, and may Ana see this household's expenses?

Google can answer the first. It has no idea what a household is, that Ana owns one, or that her brother was removed from it yesterday. Those facts live in my system, so the second answer has to come from there too.

**Delegate authentication** to an OpenID Connect provider. **Own authorisation** in your database. I use this pattern in a personal project. The login itself is the easy part; the decisions worth discussing are where permissions should live, and whether you need to issue a token of your own.

## Delegate authentication

Building password authentication means owning password storage, resets, multi-factor authentication and account recovery. An OIDC provider already does it, and does it full-time.

What comes back is an ID token: a signed statement that a given subject authenticated, issued for a specific audience. That audience is your application. Once you validate the signature, issuer, audience and expiry, you have proof of identity.

That is all you have. An ID token says nothing about roles in your domain, and [OpenID Connect](https://openid.net/specs/openid-connect-core-1_0.html) does not intend it as a credential for calling APIs. Using it as a general-purpose access token is an anti-pattern.

In Quarkus, the comfortable arrangement is to let the backend be the OIDC client. It runs the login, validates the ID token issued to it and keeps the result in an encrypted cookie.

Google's own access tokens are meant for Google's APIs, not yours. If a separate frontend must send a bearer token, use a provider that can issue access tokens for your API.

Below, "provider token" means whichever of these your application legitimately accepts.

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

household_members   (unique: household_id + app_user_id)
├── household_id
├── app_user_id
└── role
```

Key the user by `sub`, not by email. Google [documents](https://developers.google.com/identity/openid-connect/openid-connect) the subject as unique and never reused, and warns against using the email as an identifier.

If you may add a second provider, store the issuer beside the subject: uniqueness only holds within one issuer.

The two role columns are different things. `app_user_roles` describes the user across the application, where `MEMBER` is simply a regular user. `household_members` links a user to one household. Membership is a row, not a role, and the provider never needs to know when it changes.

## Permissions in the token or in the database?

With the data in place, the next question is when to read it. One option is to read it at login and put the roles inside a token.

The usual first objection is about forgery, and it is the wrong worry. Three different attacks tend to get mixed up:

- **Forging:** editing a claim that makes Ana a `MEMBER` of a household so that it says `OWNER` invalidates the signature. A server that verifies signatures properly rejects it.
- **Cracking:** recovering the signing key would allow valid tokens to be minted. The realistic path there is a weak shared secret or a leaked key, not broken cryptography.
- **Stealing:** copying a valid token requires breaking nothing. Until it expires, it works for whoever holds it. Short lifetimes, TLS and careful storage limit the damage.

The real problem with permissions baked into a token is **staleness**. Remove someone from a household at 10:00, and a token issued at 09:55 with a one-hour lifetime still says `MEMBER` until 10:55.

Grants lag in the same way.

Forcing a reissue whenever a permission changes is an anti-pattern. It couples every administrative action to every active client, and the old token stays valid unless you also add a denylist.

So the permissions should be read when the request arrives. What is missing is one place to do that, instead of repeating it in every endpoint.

## The mechanism: `SecurityIdentityAugmentor`

Quarkus has that place. It validates the provider token and builds a `SecurityIdentity`. Before the identity reaches your endpoint, a `SecurityIdentityAugmentor` can enrich it with roles from your database:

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

The token never changes. The identity derived from it is rebuilt on each request, so `@RolesAllowed("MEMBER")` checks what the database says now, not what was true at login. That is freshness without minting a token, at the price of one database lookup per authenticated request.

<a class="article-diagram" href="/articles/oidc-authorisation/request-sequence-en.svg"><img src="/articles/oidc-authorisation/request-sequence-en.svg" alt="Sequence diagram: the user signs in with the OIDC provider, the API validates the token, and the augmentor looks up the subject in the database. On first login there is no row, so the identity has no roles and the provisioning endpoint creates the user. For a known user, the roles are added and the request is authorised." loading="lazy" width="900" height="1150" /></a>

*The provider takes part in the login. Every later decision is made between the API and its own database.*

### Three details that matter

**Why `runBlocking`.** `augment` returns a `Uni` and may be called on an event-loop thread, while a JDBC-backed repository blocks. `context.runBlocking` moves the lookup to a worker thread, so a slow query does not stall unrelated requests.

**Why unknown users get no roles.** Returning the identity unchanged leaves the user authenticated without any permission from your database, so every `@RolesAllowed` endpoint answers 403.

This only fails closed if endpoints do ask for a role: `@Authenticated` alone would let that user in. Reserve it for the provisioning endpoint.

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

Quarkus does not activate the CDI request context during augmentation by default, and Hibernate ORM needs one (the [security customisation guide](https://quarkus.io/guides/security-customization) covers this). The fetch join avoids touching a lazy collection after the persistence context has closed.

The augmentor decides who gets in, so it deserves tests for four cases: anonymous, unknown subject, inactive user and known user with roles.

### The check the augmentor cannot make

Ana signs in to her own account, with her own valid token. Then she requests another household's expenses by putting that household's id in the request. Perhaps she guessed it, or saw it in a leaked URL or a screenshot.

Authentication passes. Her `MEMBER` role passes. She gets the data, because nobody asked whether Ana is a member of *this specific* household.

This is an Insecure Direct Object Reference (IDOR). OWASP calls it [Broken Object Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) (BOLA) and ranks it first in its API Security Top 10. It is basic, and it is exactly the check that goes missing when roles appear to work.

Roles answer "what kind of user is this?". Membership answers "may this user touch *this* household?". The augmentor cannot answer the second question, because it runs before the endpoint knows which household the request targets.

That check belongs in the service layer, on every household-scoped operation. Check membership before acting, or load by id *and* membership:

```sql
SELECT e.*
FROM expenses e
JOIN household_members m ON m.household_id = e.household_id
WHERE e.household_id = :householdId
  AND m.app_user_id = :currentUserId;
```

`currentUserId` is the id of the `app_users` row that the authenticated `sub` resolves to, the same lookup the augmentor makes, and is never taken from the request. An augmentor can attach household ids to the identity as attributes, but that does not replace the check where the resource is loaded.

### First login provisions, later logins retrieve

A small authenticated endpoint can create the user row on first login. If the subject is unknown, it inserts the user with minimal defaults; otherwise, it returns the existing one.

It must never recreate or reset. A returning user keeps their roles, and a deactivated one stays deactivated, so this endpoint has to look up inactive users as well.

If two first requests arrive together, the unique constraint on `provider_sub` makes one of them fail. The loser catches the violation, re-reads the winner's row in a new transaction and returns it.

Provisioning is not approval either. A new user may own a new household, but joining an existing one should require an invitation.

## Caching the augmentor

Measure before caching. If the lookup does show up, cache the roles per user:

```java
@CacheResult(cacheName = "app-user-roles")
public Set<String> rolesFor(String providerSub) {
    var user = appUserRepository.findByProviderSub(providerSub);
    return user == null
        ? Set.of()
        : user.getRoles().stream().map(Role::name).collect(Collectors.toUnmodifiableSet());
}
```

The augmentor would then call this method, on a separate bean, instead of the repository.

Cache the roles, not the whole `SecurityIdentity`: the identity carries the credential and attributes of one particular request, and should not outlive it.

There are two ways to keep the cache honest:

- **Evict on change.** Invalidate the entry when a role or the active flag changes, after the transaction commits. Provisioning counts as a change, since an empty set may already be cached for that subject.
- **Use a short TTL.** With 30 to 60 seconds, you accept that a revocation bites within a minute.

Eviction is easy on one node and hard on many. The default [Quarkus cache](https://quarkus.io/guides/cache) is local to each instance, so evicting on one leaves the others serving stale roles until their TTL expires. Fixing that takes pub/sub or a shared cache.

I would start with no cache, move to a short TTL, and add distributed eviction only if a minute of staleness is unacceptable.

## Which option, and when?

All three options delegate authentication. They differ in what you take on afterwards.

| | Provider token only | Provider token + augmentor | Your own internal token |
| --- | --- | --- | --- |
| Fits when | Tiny authenticated surface, few checks | Real endpoints with your own roles | You need to own the session |
| Permissions live in | A few explicit checks in code | Your database, read per request | Your database, optionally copied into short-lived claims |
| Permission changes apply | When the check runs | On the next request, or after the cache TTL | On reissue, unless you still check the database |
| You operate | Token validation | A lookup, perhaps a cache | Signing keys, rotation, refresh and revocation |
| Move on when | Role checks start repeating across endpoints | One of the session needs below appears | — |

### Provider token only

This is reasonable for something like a login or provisioning endpoint. Building your own token at this stage is over-engineering.

### Provider token and identity augmentor

This is reasonable once you have real resource endpoints and want fresh authorisation without owning a session. I consider it the sweet spot for most small and medium Quarkus APIs.

Its limit is worth knowing. Deactivating a user blocks them on their next uncached request, but that is an account decision. It does not let you end one stolen session and leave the user's others alone.

### Your own internal token

This becomes necessary when the session itself has to be yours:

- revoking a session, or logging out everywhere;
- accepting a second identity provider behind one internal identity;
- controlling the refresh lifecycle for mobile or offline clients;
- carrying claims only you know to downstream services;
- giving other services portable proof they can trust without calling the provider or your database.

You still delegate authentication: the provider token is exchanged for yours at login. But you now run an issuer too. The signature alone does not give you logout. The session records behind it do.

## Three objections

**Why not just use Google's token for everything?** Because it answers only one question. It identifies the user to your application, but it cannot say who belongs to a household.

**Isn't a database check on every request slow?** It is a cost, usually a small one: one indexed read in a request that will probably run several more. When measurements say otherwise, cache the roles.

**Can't someone forge permissions into the token?** Not without the signing key, and with the augmentor there are no application permissions in the token to forge.

## The token is a courier

A token is a short-lived courier. It carries a statement from one place to another and then expires. It is not the source of truth, and most of the trouble described here starts when it is treated as one.

So I would not begin by issuing tokens. The augmentor lets you own authorisation today, with one class and one query. Your own token is for the day you need to own the session as well, and that day usually announces itself with a concrete requirement.

Which requirement made you start issuing your own tokens, or convinced you not to?
