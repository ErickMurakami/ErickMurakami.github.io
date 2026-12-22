---
title: "Delegue a Autenticação, Controle a Autorização"
description: "Deixe um provedor OIDC provar quem é o usuário, mantenha as permissões no seu banco e saiba quando um augmentor de identidade no Quarkus basta."
date: 2026-12-22
category: "Segurança"
draft: false
localOnly: false
socialImage: "/articles/oidc-authorisation/social-card-pt.png"
socialImageAlt: "Card do artigo: Delegue a Autenticação, Controle a Autorização. O provedor OIDC responde quem é o usuário; o seu banco responde o que ele pode fazer."
---

[Read in English](/blog/delegate-authentication-own-authorisation/).

## Duas perguntas atrás de um botão de login

Imagine uma aplicação de finanças domésticas. Ana entra com o Google e abre as despesas compartilhadas. Quando a lista aparece, duas perguntas já foram respondidas: esta pessoa é mesmo a Ana? E a Ana pode ver as despesas desta casa?

O Google responde à primeira. Ele não faz ideia do que é uma casa na minha aplicação, de que Ana é dona de uma ou de que o irmão dela foi removido ontem. Esses fatos estão no meu sistema, então a segunda resposta também precisa sair dele.

**Delegue a autenticação** a um provedor OpenID Connect. **Controle a autorização** no seu banco de dados. Uso esse padrão em um projeto pessoal. O login em si é a parte fácil; o que merece discussão é onde as permissões devem ficar e se você precisa emitir um token próprio.

## Delegue a autenticação

Criar autenticação por senha significa assumir armazenamento de senhas, redefinição, múltiplos fatores e recuperação de contas. Um provedor OIDC já faz esse trabalho, e em tempo integral.

O que volta é um ID token: uma declaração assinada de que determinado subject se autenticou, emitida para uma audiência específica. Essa audiência é a sua aplicação. Depois de validar assinatura, emissor, audiência e expiração, você tem uma prova de identidade.

E só isso. Um ID token não diz nada sobre papéis no seu domínio, e o [OpenID Connect](https://openid.net/specs/openid-connect-core-1_0.html) não o define como credencial para chamar APIs. Usá-lo como um access token genérico é um antipadrão.

No Quarkus, o arranjo mais confortável é deixar o backend ser o cliente OIDC. Ele conduz o login, valida o ID token emitido para ele e guarda o resultado em um cookie criptografado.

Os access tokens do Google são destinados às APIs do próprio Google, não à sua. Se um frontend separado precisa enviar um bearer token, use um provedor capaz de emitir access tokens para a sua API.

Daqui em diante, "token do provedor" é aquele que a sua aplicação aceita legitimamente entre esses casos.

## Controle a autorização

O provedor entrega um identificador estável, a claim `sub`. O seu banco dá significado a ele:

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

Identifique o usuário pelo `sub`, não pelo e-mail. O Google [documenta](https://developers.google.com/identity/openid-connect/openid-connect) o subject como único e nunca reutilizado, e desaconselha usar o e-mail como identificador.

Se houver chance de adicionar um segundo provedor, guarde o emissor junto do subject: a unicidade só vale dentro de um mesmo emissor.

As duas colunas de papel são coisas diferentes. `app_user_roles` descreve o usuário na aplicação como um todo, em que `MEMBER` é apenas um usuário comum. `household_members` liga um usuário a uma casa. O vínculo é uma linha, não um papel, e o provedor nem precisa saber quando ela muda.

## Permissões no token ou no banco?

Com os dados no lugar, a próxima pergunta é quando lê-los. Uma opção é fazer isso no login e colocar os papéis dentro de um token.

A primeira objeção costuma ser sobre falsificação, e essa é a preocupação errada. Três ataques diferentes costumam ser confundidos:

- **Falsificar:** alterar uma claim que define Ana como `MEMBER` de uma casa para que diga `OWNER` invalida a assinatura. Um servidor que verifica assinaturas corretamente rejeita o token.
- **Quebrar:** descobrir a chave de assinatura permitiria emitir tokens válidos. O caminho realista para isso é um segredo compartilhado fraco ou uma chave vazada, não a quebra da criptografia.
- **Roubar:** copiar um token válido não exige quebrar nada. Até expirar, ele funciona para quem o tiver em mãos. Validade curta, TLS e cuidado no armazenamento limitam o estrago.

O verdadeiro problema de gravar permissões no token é a **defasagem**. Remova alguém de uma casa às 10h, e um token emitido às 9h55 com uma hora de validade continua dizendo `MEMBER` até as 10h55.

Concessões sofrem o mesmo atraso.

Forçar a reemissão a cada mudança de permissão é um antipadrão. Isso amarra cada ação administrativa a todos os clientes ativos, e o token antigo continua válido a menos que você também mantenha uma denylist.

Portanto, as permissões devem ser lidas quando a requisição chega. Falta um lugar único para fazer isso, em vez de repetir a leitura em cada endpoint.

## O mecanismo: `SecurityIdentityAugmentor`

O Quarkus tem esse lugar. Ele valida o token do provedor e monta uma `SecurityIdentity`. Antes que ela chegue ao endpoint, um `SecurityIdentityAugmentor` pode enriquecê-la com os papéis do seu banco:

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
                return identity; // autenticado, mas sem papéis: nega por padrão
            }
            var builder = QuarkusSecurityIdentity.builder(identity);
            user.getRoles().forEach(role -> builder.addRole(role.name()));
            return builder.build();
        });
    }
}
```

O token nunca muda. A identidade derivada dele é refeita a cada requisição, então `@RolesAllowed("MEMBER")` verifica o que o banco diz agora, não o que valia no momento do login. São permissões atualizadas sem emitir um token, ao preço de uma consulta ao banco por requisição autenticada.

<a class="article-diagram" href="/articles/oidc-authorisation/request-sequence-pt.svg"><img src="/articles/oidc-authorisation/request-sequence-pt.svg" alt="Diagrama de sequência: o usuário entra pelo provedor OIDC, a API valida o token e o augmentor busca o subject no banco. No primeiro login não há registro, então a identidade fica sem papéis e o endpoint de provisionamento cria o usuário. Para um usuário conhecido, os papéis são adicionados e a requisição é autorizada." loading="lazy" width="900" height="1150" /></a>

*O provedor participa do login. Todas as decisões seguintes acontecem entre a API e o próprio banco.*

### Três detalhes que importam

**Por que `runBlocking`.** `augment` devolve um `Uni` e pode ser chamado em uma thread do event loop, enquanto um repositório sobre JDBC é bloqueante. `context.runBlocking` leva a consulta para uma worker thread, e uma query lenta não trava requisições que nada têm a ver com ela.

**Por que usuários desconhecidos ficam sem papéis.** Devolver a identidade como veio mantém o usuário autenticado, mas sem nenhuma permissão do seu banco, e todo endpoint com `@RolesAllowed` responde 403.

Isso só nega por padrão se os endpoints de fato exigirem um papel: `@Authenticated` sozinho deixaria esse usuário entrar. Reserve essa anotação para o endpoint de provisionamento.

**O que `getName()` devolve.** Este passa despercebido com facilidade. O nome do principal depende da configuração, e o preset do Quarkus para o Google usa a claim `name`, que é um nome de exibição. A busca precisa do subject:

```properties
quarkus.oidc.provider=google
quarkus.oidc.token.principal-claim=sub
```

O repositório cuida das duas últimas regras: usuários inativos não são encontrados, e os papéis vêm carregados com o usuário.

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

Por padrão, o Quarkus não ativa o contexto de requisição do CDI nessa etapa, e o Hibernate ORM precisa dele (o [guia de customização de segurança](https://quarkus.io/guides/security-customization) trata do assunto). O fetch join evita acessar uma coleção lazy depois que o contexto de persistência foi fechado.

O augmentor decide quem entra, então merece testes para quatro casos: anônimo, subject desconhecido, usuário inativo e usuário conhecido com papéis.

### A verificação que o augmentor não consegue fazer

Ana entra na própria conta, com o próprio token válido. Em seguida, pede as despesas de outra casa colocando o id dela na requisição. Talvez tenha adivinhado esse id, ou o tenha visto em uma URL vazada ou em uma captura de tela.

A autenticação passa. O papel `MEMBER` passa. Ela recebe os dados, porque ninguém perguntou se Ana faz parte *desta casa específica*.

Isso é uma referência insegura e direta a objetos, ou IDOR (Insecure Direct Object Reference). A OWASP a chama de [Broken Object Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) (BOLA) e a coloca em primeiro lugar no API Security Top 10. É o básico, e é exatamente a verificação que falta quando os papéis parecem funcionar.

Papéis respondem "que tipo de usuário é este?". O vínculo responde "este usuário pode mexer *nesta* casa?". O augmentor não consegue responder à segunda pergunta, porque executa antes que o endpoint saiba qual casa a requisição quer acessar.

Essa verificação pertence à camada de serviço, em toda operação no escopo de uma casa. Confira o vínculo antes de agir, ou busque por id *e* vínculo:

```sql
SELECT e.*
FROM expenses e
JOIN household_members m ON m.household_id = e.household_id
WHERE e.household_id = :householdId
  AND m.app_user_id = :currentUserId;
```

`currentUserId` é o id da linha de `app_users` correspondente ao `sub` autenticado, a mesma busca que o augmentor faz, e nunca vem da requisição. Um augmentor pode anexar ids de casas à identidade como atributos, mas isso não substitui a verificação no ponto em que o recurso é carregado.

### O primeiro login provisiona, os seguintes consultam

Um pequeno endpoint autenticado pode criar o registro do usuário no primeiro login. Se o subject é desconhecido, ele insere o usuário com o mínimo necessário; caso contrário, devolve o que já existe.

Ele nunca pode recriar ou redefinir dados. Quem volta mantém seus papéis e, se foi desativado, continua desativado. Por isso, esse endpoint também precisa enxergar usuários inativos.

Se duas primeiras requisições chegam juntas, a restrição de unicidade em `provider_sub` faz uma delas falhar. A perdedora captura a violação, relê em uma nova transação a linha criada pela vencedora e a devolve.

Provisionar também não é aprovar. Um usuário novo pode ser dono de uma casa nova, mas entrar em uma existente deveria exigir convite.

## Cache no augmentor

Meça antes de colocar cache. Se a consulta aparecer nas medições, guarde os papéis por usuário:

```java
@CacheResult(cacheName = "app-user-roles")
public Set<String> rolesFor(String providerSub) {
    var user = appUserRepository.findByProviderSub(providerSub);
    return user == null
        ? Set.of()
        : user.getRoles().stream().map(Role::name).collect(Collectors.toUnmodifiableSet());
}
```

O augmentor passaria a chamar esse método, em um bean separado, no lugar do repositório.

Guarde os papéis, não a `SecurityIdentity` inteira: ela carrega a credencial e os atributos de uma requisição específica e não deveria sobreviver a ela.

Há duas formas de manter esse cache confiável:

- **Invalidar na mudança.** Remova a entrada quando um papel ou o indicador de ativo mudar, depois do commit da transação. O provisionamento também conta, porque um conjunto vazio pode já estar em cache para aquele subject.
- **Usar um TTL curto.** Com 30 a 60 segundos, você aceita que uma revogação faça efeito em até um minuto.

Invalidar é fácil em um nó e difícil em vários. O [cache padrão do Quarkus](https://quarkus.io/guides/cache) é local a cada instância: invalidar em uma deixa as outras servindo papéis antigos até o TTL vencer. Resolver isso exige pub/sub ou um cache compartilhado.

Eu começaria sem cache, passaria para um TTL curto e só adotaria invalidação distribuída se um minuto de defasagem fosse inaceitável.

## Qual opção, e quando?

As três opções delegam a autenticação. O que muda é quanto você assume depois dela.

| | Só o token do provedor | Token do provedor + augmentor | Token interno próprio |
| --- | --- | --- | --- |
| Faz sentido quando | Superfície autenticada mínima, poucas verificações | Endpoints de verdade, com papéis próprios | Você precisa controlar a sessão |
| Onde ficam as permissões | Em poucas verificações explícitas no código | No seu banco, lidas a cada requisição | No seu banco, com cópia opcional em claims de curta duração |
| Mudanças de permissão valem | Quando a verificação executa | Na requisição seguinte, ou após o TTL do cache | Na reemissão, a menos que você ainda consulte o banco |
| O que você opera | Validação do token | Uma consulta, talvez um cache | Chaves de assinatura, rotação, refresh e revogação |
| Hora de avançar | Verificações de papel se repetem entre endpoints | Surge uma das necessidades de sessão abaixo | — |

### Só o token do provedor

É razoável para algo como um endpoint de login ou provisionamento. Criar um token próprio nessa fase é excesso de engenharia.

### Token do provedor com augmentor de identidade

É razoável quando já existem endpoints de recursos e você quer autorização atualizada sem assumir a sessão. Para mim, é o ponto de equilíbrio da maioria das APIs Quarkus pequenas e médias.

Vale conhecer o limite. Desativar um usuário o bloqueia na próxima requisição fora do cache, mas essa é uma decisão sobre a conta. Ela não permite encerrar uma única sessão roubada e preservar as demais.

### Token interno próprio

Torna-se necessário quando a própria sessão precisa ser sua:

- revogar uma sessão ou sair de todos os dispositivos;
- aceitar um segundo provedor por trás de uma única identidade interna;
- controlar o ciclo de refresh em clientes móveis ou offline;
- levar a outros serviços claims que só você conhece;
- oferecer a eles uma prova portátil, confiável sem consultar o provedor nem o seu banco.

A autenticação continua delegada: no login, o token do provedor é trocado pelo seu. Mas agora você também opera um emissor. A assinatura sozinha não oferece logout. Quem oferece são os registros de sessão por trás dela.

## Três objeções

**Por que não usar o token do Google para tudo?** Porque ele responde a uma única pergunta. Ele identifica o usuário para a sua aplicação, mas não sabe quem pertence a uma casa.

**Consultar o banco a cada requisição não é lento?** É um custo, geralmente pequeno: uma leitura indexada em uma requisição que provavelmente fará outras. Quando as medições disserem o contrário, coloque os papéis em cache.

**Não dá para falsificar permissões no token?** Não sem a chave de assinatura, e com o augmentor nem há permissões da aplicação no token para falsificar.

## O token é um mensageiro

Um token é um mensageiro de vida curta. Leva uma declaração de um lugar a outro e expira. Ele não é a fonte da verdade, e boa parte dos problemas descritos aqui começa quando é tratado como se fosse.

Por isso, eu não começaria emitindo tokens. O augmentor permite controlar a autorização hoje, com uma classe e uma consulta. O token próprio fica para o dia em que você também precisar controlar a sessão, e esse dia costuma chegar com um requisito concreto.

Que requisito fez você começar a emitir seus próprios tokens, ou convenceu você a não fazer isso?
