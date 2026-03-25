# Настройка GitLab Runner для проекта shop

## 1. Переадресация на правильный URL

Чтобы при переходе по ссылке на раннер открывался корректный URL GitLab (а не `http://ID-контейнера`), при регистрации раннера укажите правильный **GitLab URL**:

```bash
# При регистрации runner (gitlab-runner register) укажите:
GitLab URL: https://ваш-gitlab.example.com/
```

Либо в конфиге раннера `config.toml` задайте URL в секции `[runners]` через переменные окружения при запуске контейнера раннера, например:

```toml
[[runners]]
  name = "shop-runner"
  url = "https://ваш-gitlab.example.com"
  # ...
```

В Docker-окружении часто достаточно при регистрации указать правильный `CI_SERVER_URL` (тот же GitLab URL). Тогда интерфейс GitLab будет строить ссылки на пайплайн/джобы с этим хостом.

---

## 2. Артефакты и 500 ошибка (Bind mount vs Volume)

Если артефакты отдаются с раннера и при скачивании получаете **500**, причина часто в том, что каталог сборки/артефактов смонтирован через **Bind mount** с хоста, и права (UID/GID) внутри контейнера не совпадают с пользователем GitLab Runner на хосте.

### Вариант A: Использовать Volume вместо Bind mount для `builds_dir`

В `config.toml` задайте для раннера отдельный **volume** для каталога сборок, а не bind mount:

```toml
[[runners]]
  name = "shop-runner"
  url = "https://ваш-gitlab.example.com"
  executor = "docker"
  [runners.docker]
    volumes = ["/cache", "runner-builds:/builds"]
  # Не монтируйте с хоста типа - "./builds:/builds"
```

Тогда создайте named volume и при первом запуске **скопируйте в него данные**, если там должны лежать конфиги/данные GitLab Runner:

```bash
# Создать volume
docker volume create runner-builds

# Если нужно перенести существующий каталог сборок в volume (один раз):
docker run --rm -v /путь/к/текущим/builds:/from -v runner-builds:/to alpine sh -c "cp -a /from/. /to/"
```

В `config.toml` укажите этот volume для `builds` (конкретный путь зависит от вашей конфигурации executor).

### Вариант B: Права на каталог при Bind mount

Если оставляете Bind mount, задайте на хосте владельца каталога сборок того же пользователя, под которым работает процесс `gitlab-runner` (часто `gitlab-runner`):

```bash
sudo chown -R gitlab-runner:gitlab-runner /путь/к/builds
```

После этого перезапустите раннер и перезапустите пайплайн.

---

## 3. Запуск пайплайна

Пайплайн описан в корне репозитория в `.gitlab-ci.yml`. Он выполняется при создании/обновлении **Merge Request** и включает:

- **validate**: проверка сборки backend (Node) и frontend (React)
- **lint**: ESLint для backend и frontend, отчёты в `reports/`
- **test**: unit-тесты backend (Jest), тесты frontend (React Testing Library)
- **artifact**: артефакты (сборка frontend, отчёты линтера, покрытие) сохраняются в GitLab

Раннер должен иметь доступ к образу `node:20-alpine` (Docker pull или пресборка).
