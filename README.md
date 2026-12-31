# DeepGlow — Mod Fabric do podświetlania bloków pod ziemią

Wygenerowany projekt dla **Minecraft 1.21.4** (Fabric Loader 0.16.10, Java 21).

## Jak automatycznie zrobić plik .jar na GitHubie (bez instalowania Javy)?
1. Utwórz nowe repozytorium na GitHubie (np. `deepglow`).
2. Rozpakuj ten plik `.zip` i wrzuć całą zawartość do repozytorium (przez **Add file → Upload files** albo `git push`). Upewnij się, że plik `.github/workflows/build-jar.yml` również trafił do repozytorium.
3. Wejdź w zakładkę **Actions** na GitHubie — workflow **Build Minecraft Mod (.jar)** uruchomi się sam (możesz też kliknąć **Run workflow**).
4. Po około 1–2 minutach wejdź w zakończony bieg i pobierz gotowy plik `.jar` z sekcji **Artifacts → deepglow-1.21.4-jar**.

## Jak zbudować plik .jar lokalnie?
1. Rozpakuj ten folder i otwórz w terminalu (wymagane **Java 21**).
2. Wygeneruj wrapper Gradle: `gradle wrapper`.
3. Uruchom `./gradlew build` (na Windows: `gradlew.bat build`).
4. Gotowy plik moda znajdziesz w `build/libs/deepglow-1.0.0.jar`.

## Instalacja w grze
1. Zainstaluj **Fabric Loader 0.16.10** dla Minecraft 1.21.4.
2. Wrzuć **Fabric API (0.119.2+1.21.4)** oraz `deepglow-1.0.0.jar` do folderu `.minecraft/mods/`.
3. Opcjonalnie skopiuj plik `config/deepglow.json` do `.minecraft/config/deepglow.json`.
4. W grze wciśnij **G**, aby otworzyć GUI moda (3 zapisanych bloków).
