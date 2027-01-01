# TERMINA / PUBLIC BUILD WATCH

Nieoficjalny tracker publicznej gałęzi **Fear & Hunger 2: Termina** na Steamie (App ID: `2171440`).

## Strona

Po wdrożeniu przez GitHub Pages:
https://wiadro-legenda.github.io/Terminus/

## Jak działa

- GitHub Actions sprawdza publiczny build Steam co 15 minut.
- Dane są zapisywane w `status.json`.
- Strona odświeża status co 5 minut i pokazuje czas od ostatniej aktualizacji buildu.
- Pierwszy odczyt ustawia punkt odniesienia. Powiadomienie o patchu pojawia się dopiero po wykryciu późniejszej zmiany build ID.
- Historia przechowuje do 10 ostatnich wykrytych buildów.

## Ręczne uruchomienie

Otwórz zakładkę **Actions**, wybierz **Check Fear & Hunger 2 public build**, a następnie **Run workflow**.

Projekt nie jest powiązany z twórcami gry ani Valve.
