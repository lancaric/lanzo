# LANZO CMS Phase 2 — lokálna implementácia

**Lokálne akceptačné kritériá Phase 2 prešli 13. decembra 2026.** CMS funguje cez Node aj lokálny Worker. Chromium overilo celý projektový scenár a produkčný artefakt prešiel kontrolou izolácie.

## Rozsah a východiská

Práca nadviazala na rozpracované zmeny Phase 1 vo vetve `main` pri commite `8be5891`. Revízie, publikovanie, lokalizácie, relácie vlastníka a existujúci editor už tvorili základ. Medzery sa týkali redakčného prehľadu, odstraňovania taxonómie a médií, spracovania obrázkov a náhľadov na lokálnom Workeri. [Gap analysis](CMS_PHASE_2_GAP_ANALYSIS.md) · [Implementačný plán](CMS_PHASE_2_PLAN.md)

## Implementované funkcie

| Oblasť     | Výsledok                                                                                                                                                                                                                                                                                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard  | Súkromný prehľad číta konzistentný snapshot z PostgreSQL. Zobrazuje aktívne a publikované projekty, rozpracované projekty, aktívne referencie a posledných 12 redakčných udalostí. Rýchle akcie vytvoria položku alebo otvoria médiá.                                                                                                                 |
| Projekty   | Existujúce vytvorenie, priradenie jednej kategórie a štítkov, koncepty a publikovanie podľa jazyka, história a obnova revízií fungujú aj cez lokálny Worker. Archív funguje ako logické odstránenie projektu a zachováva rezervované slugy.                                                                                                           |
| Referencie | Slovenské a anglické znenie, správa poradia, validácia a publikovanie na základe súhlasu používajú existujúce transakčné pravidlá. Stiahnutie je logické odstránenie, ktoré zachováva históriu a odoberá verejnú viditeľnosť.                                                                                                                         |
| Taxonómia  | Chránené odstránenie nepoužitej kategórie alebo štítku kontroluje očakávanú verziu a priradenia. Cudzie kľúče chránia aj súbežné priradenia. Úspech sa zapíše do auditu.                                                                                                                                                                              |
| Médiá      | Zdieľané spracovanie JPEG, PNG a WebP používa Sharp, limit 8 MiB a 20 miliónov pixelov. Overuje typ a dekódovaný obsah, odmieta animované obrázky a generuje normalizovaný WebP do 2 400 × 1 800 px a náhľad do 400 × 300 px. Kľúče používa bez pôvodného názvu súboru. Existujúci obrázok bez náhľadu sa zobrazí v pôvodnom normalizovanom variante. |
| Editor     | Rozhranie má prehľad, SK/EN texty, stav prekladu v zozname, potvrdenie odstránenia, hlásenie chyby a obmedzenie odchodu z neuloženého konceptu. Archivované a stiahnuté položky možno zobraziť prepínačom.                                                                                                                                            |

## Architektúra a migrácia

Express, OIDC, relácie vlastníka a ochrana Origin/CSRF zostávajú v zdieľanom routeri. Každý Worker request má vlastný databázový klient a cleanup. Špeciálny profil `local-cms-worker.ts` používa existujúcu čítaciu projekciu publikovaných dát, súkromné náhľady a rovnaké kontroly prístupu k médiám ako Node. Spracovanie obrázkov vo workerd sa volá cez lokálny service binding. Za ním beží ten istý Node/Sharp procesor. Bity na Node obsluhuje súkromný filesystem a vo workerd emulovaný R2 bucket Miniflare.

Upload po spracovaní založí záznam `pending`, uloží oba objekty a označí záznam ako `ready`. Mazanie prebehne iba pri obrázku bez odkazov z projektových revízií a portrétov. Najprv uloží stav `deleting`, potom odstráni objekty a databázový záznam. Opakovanie toleruje už odstránený objekt. Po čiastočnom zlyhaní sa aktualizuje knižnica, aby bol dostupný opakovaný pokus. Funkcia sprístupní iba pripravený obrázok a anonymnému návštevníkovi ho vydá iba pri platnom publikovanom odkaze.

Migrácia `20261211090000_media_deletion` pridáva SQL ochrany stavu `deleting`, zablokuje nové priradenia počas mazania a povoľuje aplikačnej role dokončiť odstránenie záznamu. Zápis na riadku média pri priradení zosúladí súbežné zápisy so serializovateľným mazaním. Migrácia používa existujúce tabuľky a stavy. Aplikovala sa na dočasné lokálne databázy PostgreSQL 16.

## Spustené overenia

| Beh                                                | Skutočný výsledok                                                                                                                                                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lokálny Worker v Chromiu                           | Prešlo podpísané prihlásenie, dashboard, vytvorenie kategórie a projektu, upload a výber obrázka, uloženie, náhľad a úprava oboch jazykov, publikovanie aj overenie 404 po odpublikovaní. Slovenský prehľad a klávesnicová navigácia prešli pri šírke 360 px. |
| Finálny beh databázových a autentifikačných testov | **36/36.** Node DB/OIDC, lokálny Worker CMS, simulovaný výpadok úložiska, Worker DB a timeouty. `test-results/cms2-database-final.tap`                                                                                                                        |
| Finálny beh Node editoru a verejného Workera       | **30/30.** Node Chromium editor, revízie, médiá a súkromné náhľady, public Worker izolácia, SSR, assety a Chromium. `test-results/cms2-editor-final.tap`                                                                                                      |
| Foundation, formuláre a Worker HTTP/assety         | **52/52** v širšom regresnom behu pred poslednými úpravami editora a migrácie. `test-results/cms2-regression.tap`                                                                                                                                             |
| Lokálny build a typy                               | Produkčný build vrátane Prisma generovania, kontroly artefaktov a workspace typecheck prešli. `test-results/cms2-verified-build.log`, `test-results/cms2-verified-typecheck.log`                                                                              |

Worker API scenár overil upload, odmietnutie poškodeného súboru, nesprávneho MIME a nadlimitného uploadu, stiahnutie náhľadu, odmietnutie mazania používaného obrázka, bezpečné odstránenie voľného obrázka, taxonómiu, SK/EN draft a chránený náhľad, úpravu, odmietnutie zastaranej verzie, publikovanie, čítanie verejnej stránky, odpublikovanie, archiváciu, poradie referencií a stiahnutie verejne publikovanej referencie. Worker databázový beh overil aj izoláciu paralelných requestov, 503 pri nedostupnej DB, rollback pri prerušených operáciách a cleanup relácií.

Prvé obnovené testy odhalili chybné porovnanie percent-enkódovaných prihlasovacích údajov v mock OIDC a príliš presné selektory vyplnených formulárov v Playwright. Po korekcii mocku a selektorov prešli. Niektoré spojenia počas lokálneho prehliadačového behu vypísali TLS diagnostiku pre dočasný certifikát Miniflare. Finálny beh skončil s kódom 0 a overované HTTP operácie odpovedali očakávanými stavmi. `test-results/cms2-chromium-final.log`

Finálny lint, kontrola formátovania a `git diff --check` prešli. Po ukončení testov nezostali dočasné PostgreSQL kontajnery. CI obsahuje Worker CMS test a Chromium scenár.

## Bezpečnosť a pozorované hranice

- Súkromné požiadavky používajú autentifikovanú reláciu, mutácie kontrolujú Origin a CSRF. Cache hlavičky a indexovanie náhľadov ostávajú súkromné. Anonymný prístup k draftom a médiám bez publikovaného odkazu bol odmietnutý.
- Obnova po zlyhaní úložiska bola overená samostatným testom nad skutočným PostgreSQL a s injektovanou chybou byte-storage adaptéra. Po prvej chybe bol obrázok neprístupný, zablokovala sa zmena z `deleting` aj nové priradenie a po opakovaní zmizol záznam aj súbory.
- Verejný produkčný artefakt sa zostavil lokálne a kontroloval v workerd. CMS dashboard, OIDC, taxonómia, médiá a náhľad vracajú 404. Verejné SK/EN SSR a assety prešli. V jeho závislostiach chýba CMS runtime, mock OIDC a lokálny image processor. V prehliadačových assetoch zostáva lazy chunk zdieľaného editora z existujúcej architektúry bez súkromných údajov alebo funkčných serverových CMS rout.
- Existujúci test TCP resetu overuje atómovosť a cleanup. Už odoslaný COMMIT môže dobehnúť. Explicitné zrušenie pred COMMIT používa kontrolu signálu.
- Projekty a referencie sa odstránia logicky. Historické revízie môžu blokovať fyzické odstránenie obrázka aj po stiahnutí z webu. Voľba chráni históriu a súhlas. Prípadné fyzické vymazanie podľa retenčných pravidiel vyžaduje samostatný návrh.
- Pri zlyhanom uploade môže zostať záznam `pending` a časť objektov. Po hodine možno nepoužitý záznam odstrániť cez knižnicu. Lokálny profil nemá automatický reconciler a pri zatvorení okna odstráni celý dočasný dataset.
- Editor stále načítava redakčné kolekcie spoločne. Samostatná obnova každej kolekcie, stabilné odkazy na výber v editore a meranie potreby stránkovania zostávajú v širšom pláne. Pri ďalšej fáze je vhodné rozhodnúť aj o dlhodobej obnove objektov, limitoch hostovaného procesora a prevádzkovej obnove identity.
- Reálny OIDC issuer, hostovaný R2 a konfiguračné nasadenie v Cloude zostávajú mimo lokálnej verifikácie. História Phase 1 zaznamenáva ďalšie hranice lokálneho throttlingu a overovania pôvodu klientskeho spojenia.

## Lokálne spustenie

Predpoklady sú Node 22.19 alebo novšia podporovaná verzia 22.x, pnpm 10, lokálny Docker s PostgreSQL 16 a Chromium z Playwright. Node TLS scenár navyše používa OpenSSL. Príkazy sa spúšťajú z koreňa repozitára. Vo Windows PowerShell možno použiť `pnpm.cmd`.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm build
pnpm cms:local
```

Posledný príkaz založí dočasný PostgreSQL kontajner na loopbacku, vytvorí roly, aplikuje migrácie, spustí Miniflare na `https://localhost:8789` a otvorí lokálny Chromium editor. Dedikovaný kontext prehliadača používa testovací podpisový kľúč a lokálny service binding. Po zatvorení okna alebo Ctrl+C sa prostredie odstráni. Pre headless test použite `pnpm cms:local --check`. Po násilnom prerušení procesu použite `docker ps -a --filter name=lanzo-phase5-` a zastavte iba konkrétny dočasný kontajner patriaci k danému behu.

## Súbory zmenené v Phase 2

| Oblasť              | Pridané alebo upravené súbory                                                                                                                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin a Worker      | `apps/api/src/admin/api.ts`, `apps/api/src/admin/admin-router.ts`, `apps/api/src/admin/content-routes.ts`, `apps/api/src/admin/media-routes.ts`, `apps/api/src/local-cms-worker.ts`                                                                               |
| Úložisko a DB       | `apps/api/src/database/media.ts`, `apps/api/src/database/media-store.ts` (nový), `apps/api/src/database/worker-media.ts` (nový), `prisma/migrations/20261211090000_media_deletion/migration.sql` (nový)                                                           |
| Editor              | `apps/web/src/admin/app.tsx`, `apps/web/src/admin/editor-copy.ts`, `apps/web/src/admin/editor.css`, `apps/web/src/admin/entry-editor.tsx`                                                                                                                         |
| Lokálny profil a CI | `scripts/local-cms.mjs`, `scripts/local-image-processor.mjs`, `scripts/local-oidc.mjs` (všetky nové), `package.json`, `.github/workflows/ci.yml`                                                                                                                  |
| Testy               | `tests/integration/admin-auth.mjs`, `tests/integration/phase-6.test.mjs`, `tests/integration/worker-runtime.test.mjs`, `tests/integration/worker-cms.test.mjs`, `tests/integration/worker-editorial.mjs` (nový), `tests/integration/browser-editorial.mjs` (nový) |
| Dokumentácia        | `docs/CMS_PHASE_2_GAP_ANALYSIS.md`, `docs/CMS_PHASE_2_PLAN.md`, `docs/CMS_PHASE_2_REPORT.md` (všetky nové)                                                                                                                                                        |

Zmeny pracovného stromu z Phase 1 sú evidované v [reporte Phase 1](CMS_PHASE_1_REPORT.md). Verejný Worker entry a všetky tri chránené konfigurácie Wrangler boli porovnané s commitom `8be5891`.
