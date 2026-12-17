# File Organizer

File Organizer — консольний застосунок на Node.js для аналізу локальних
директорій. Він може сканувати файли та показувати статистику, знаходити
дублікати за SHA-256, копіювати файли до папок за типом і знаходити або
видаляти файли, старші за вказаний термін.

Команди показують прогрес під час виконання. Класи команд успадковуються від
`EventEmitter` і надсилають подію `progress` із поточною кількістю та загальною
кількістю файлів; CLI відображає ці дані спільним прогрес-баром.

## Вимоги

- Node.js 18 або новіший.
- npm (входить до складу Node.js).

Застосунок використовує лише вбудовані модулі Node.js, сторонні пакети не
потрібні.

## Встановлення

1. Завантажте або клонуйте репозиторій курсу.
2. У терміналі перейдіть до директорії проєкту:

   ```sh
   cd "T2 event loop\file-organizer"
   ```

3. Перевірте версії Node.js та npm і встановіть залежності:

   ```sh
   node --version
   npm --version
   npm install
   ```

`npm install` не завантажує сторонніх пакетів: команда підготує npm-проєкт до
запуску.

## Використання

Команди можна запускати через Node.js:

```sh
node file-organizer.js <команда> <аргументи>
```

Або через npm-скрипти, передаючи аргументи після `--`:

```sh
npm run scan -- <директорія>
npm run duplicates -- <директорія>
npm run organize -- <джерело> --output <директорія>
npm run cleanup -- <директорія> --older-than <днів> [--confirm]
```

Якщо шлях містить пробіли, візьміть його в лапки. Команда довідки:

```sh
node file-organizer.js --help
```

### `scan`

Рекурсивно сканує директорію та підсумовує її файли.

```sh
node file-organizer.js scan "C:\Users\Alex\Downloads"
```

Приклад результату:

```text
Scanning: C:\Users\Alex\Downloads
Scanning           [========================] 5/5 (100%)

Scan Results
Total files: 5
Total size: 12.4 MB

By file type:
  .jpg     3 files  11.2 MB
  .pdf     2 files  1.2 MB

File age:
  Last 7 days: 2 files
  Last 30 days: 4 files
  Older than 90 days: 1 files

Largest files:
  1. photo.jpg - 8.0 MB
  2. scan.pdf - 900.0 KB
  3. image.jpg - 700.0 KB

Oldest file: old-report.pdf (modified 120 days ago)
```

Звіт містить загальну кількість і розмір файлів, розподіл за розширеннями,
вікові категорії, три найбільші файли та найстаріший файл.

### `duplicates`

Порівнює SHA-256 хеші файлів і показує групи з однаковим вмістом.

```sh
node file-organizer.js duplicates "C:\Users\Alex\Downloads"
```

Приклад результату:

```text
Checking for duplicates: C:\Users\Alex\Downloads
Checking duplicates [========================] 5/5 (100%)
Found 1 duplicate groups:

Group 1 (SHA-256: a636bd7cd42060a4d07fa1bfbcc010eb7794c2ba721e1e3e4c20335a15b66eaf)
  C:\Users\Alex\Downloads\copy.pdf
  C:\Users\Alex\Downloads\archive\report.pdf
  Wasted space: 400.0 KB

Total wasted space: 400.0 KB
```

Якщо дублікатів немає, команда повідомить про це. Розмір втраченого простору
рахується без першої копії у кожній групі.

### `organize`

Копіює файли з вихідної директорії до папок за категоріями: `Documents`,
`Images`, `Archives`, `Code`, `Videos` та `Other`. Оригінали залишаються на
місці. Якщо ім'я файлу вже зайняте, до нового імені додається суфікс, наприклад
`photo(1).jpg`.

```sh
node file-organizer.js organize "C:\Users\Alex\Downloads" --output "C:\Users\Alex\Organized"
```

Обов'язковий параметр:

- `--output <директорія>` — директорія, у яку створюються папки категорій і
  копіюються файли. Вона має відрізнятися від директорії-джерела.

Приклад результату:

```text
Organizing C:\Users\Alex\Downloads into C:\Users\Alex\Organized
Copying            [========================] 5/5 (100%)

Organization complete:
  Documents: 2 files
  Images: 3 files
  Archives: 0 files
  Code: 0 files
  Videos: 0 files
  Other: 0 files
Total copied: 5 files (12.4 MB)
```

### `cleanup`

Знаходить файли, час зміни яких більше за заданий вік. За замовчуванням це
безпечний попередній перегляд: файли не видаляються.

```sh
node file-organizer.js cleanup "C:\Users\Alex\Downloads" --older-than 90
```

Параметри:

- `--older-than <днів>` — обов'язковий невід'ємний поріг віку в днях. Файл
  потрапляє до результату, якщо він старший за цей поріг.
- `--confirm` — підтверджує видалення знайдених файлів. Без цього прапорця
  команда працює в режимі dry run.

Приклад попереднього перегляду:

```text
Cleanup: C:\Users\Alex\Downloads
Looking for files older than 90 days...
Finding old files     [========================] 3/3 (100%)

Found 1 files.
C:\Users\Alex\Downloads\old-report.pdf
  Size: 400.0 KB
  Modified: 120 days ago (2026-08-19)

Total: 1 files (400.0 KB)
DRY RUN MODE: No files were deleted. Use --confirm to delete them.
```

Щоб видалити знайдені файли, повторіть команду з `--confirm`:

```sh
node file-organizer.js cleanup "C:\Users\Alex\Downloads" --older-than 90 --confirm
```

Під час видалення прогрес показується як `current/total`, наприклад
`Deleting [============            ] 2/4 (50%)`. Видалення є незворотним,
перевірте список у dry run перед використанням `--confirm`.

## Помилки

Помилки файлової системи показуються з повідомленнями, що відповідають типу
помилки. Наприклад, `ENOENT` означає, що файл або директорію не знайдено,
`EACCES`/`EPERM` — недостатньо прав, `ENOSPC` — закінчилося місце на диску.
Перевірте вказаний шлях і права доступу та повторіть команду.

## Структура проєкту

```text
file-organizer/
├── file-organizer.js  # Точка входу CLI, аргументи, виведення результатів і прогресу
├── package.json       # npm-скрипти та метадані проєкту
├── README.md          # Інструкція користувача
└── lib/
    ├── files.js       # Обхід директорій, форматування розміру та повідомлень про помилки
    ├── scanner.js     # Сканування та збір статистики файлів
    ├── duplicates.js  # Пошук груп файлів із однаковим SHA-256
    ├── organizer.js   # Копіювання файлів до категорій за типом
    └── cleanup.js     # Пошук старих файлів і видалення з підтвердженням
```
