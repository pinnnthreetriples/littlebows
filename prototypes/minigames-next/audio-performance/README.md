# Сравнение звука LittleBows

[Финальные замеры CPU](report/CPU.md) · [Первый аудит и таблицы](report/README.md) · [Графики](report/graphs.svg) · [Как повторить](../docs/AUDIO-BENCHMARK.md) · [Архитектура](../docs/AUDIO-PERFORMANCE.md)

## Послушать

На этой машине откройте [11 игровых сцен](http://127.0.0.1:5290/). После выбора сцены переключайте варианты во время звучания. В режиме X/Y версия скрыта до ответа. Начните на небольшой громкости, особенно при прослушивании разности с десятикратным усилением. Музыкальные композиции в меню не входят.

Если сервер остановлен, запустите из `prototypes/minigames-next` первую команду. Вторая открывает [доступные пары AAC](http://127.0.0.1:5291/) в отдельном процессе.

```powershell
node tools/audio-bench/listen.mjs --a ref --b release --port 5290
node tools/audio-bench/listen.mjs --a ref-m4a --b final-m4a --port 5291
```

## Найти исходные данные

Полные JSON, записи и промежуточные результаты остаются в этом рабочем дереве под игнорируемыми путями. Git хранит отчёт, графики, [числовую сводку](report/measurements.json) и [сам стенд](../tools/audio-bench/). После чистого клонирования нужно заново создать записи.

| Что проверять | До | После |
| --- | --- | --- |
| 19 коротких сцен | [ref](ref/virtual-ogg.json) | [release](release/virtual-ogg.json) |
| 100 вращений каждого типа | [ref-stress](ref-stress/virtual-ogg.json) | [final-stress](final-stress/virtual-ogg.json) и [AAC](release/virtual-m4a.json) |
| 1000 циклов с музыкой | [ref-stress](ref-stress/virtual-ogg.json) | [release](release/virtual-ogg.json) |
| 20 минут по часам | [ref-real](ref-real/live-ogg.json) | [real](real/live-ogg.json) |
| Пять пар CPU | `ref-1` … `ref-5` | `final-1` … `final-5` |
| Ограничение CPU и трасса GC | `ref-limits`, `ref-trace` | `final-limits`, `final-trace` |
| Переключатели и процессы | [ref-live](ref-live/) | [final-live](final-live/) |
| Сеть и кеш | [ref-net](ref-net/network-ogg.json) | [final-net](final-net/network-ogg.json) |
| Игра в браузере | [Пять пар на игру](benchmarks/game.json) | [Медленная сеть](benchmarks/game-slow.json) |
| Одинаковый момент входа на медленной сети | [Вход через 21 с](benchmarks/game-slow-enter21000.json) | В этом же файле |
| Записи для A/B | [ref](recordings/ref/) | [release](recordings/release/) |

Вычитание и анализ WAV доступны для [Opus](comparison/release.json), [44,1 кГц](comparison/release-44.json), [AAC](comparison/check-aac.json) и [музыкальных стыков](comparison/checked-music.json). Старые папки `baseline`, `optimized` и их варианты содержат промежуточные опыты Claude. Сравнивайте только пары из одной строки. Сводка указывает, где применялся ранний вариант той же реализации для 48 кГц.
