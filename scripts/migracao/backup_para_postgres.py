"""Gera uma importação SQL privada e transacional do backup JSON do BzGym."""
import argparse
import json
import os
import re
from pathlib import Path
from zipfile import ZipFile

APP_ID = "69b152b7ec586487b4d800db"


def sql_text(value):
    return "'" + value.replace("'", "''") + "'"


def records_from_backup(source):
    with ZipFile(source) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        schemas = json.loads(archive.read("schemas.json"))
        entities = manifest["entities"]
        if manifest["app_id"] != APP_ID or len(entities) != manifest["entity_count"]:
            raise ValueError("Manifesto incompatível com o BzGym")
        if set(entities) != {schema["entity_name"] for schema in schemas}:
            raise ValueError("As entidades do manifesto e dos esquemas divergem")
        records = {}
        for name, metadata in entities.items():
            if not re.fullmatch(r"[A-Za-z0-9_]+", name):
                raise ValueError("Nome de entidade inválido")
            rows = json.loads(archive.read(f"entidades/{name}.json"))
            ids = {row["id"] for row in rows}
            if len(rows) != len(ids) or len(rows) != metadata["count"]:
                raise ValueError(f"Contagem ou IDs inválidos em {name}")
            if any(not isinstance(record_id, str) or not record_id for record_id in ids):
                raise ValueError(f"ID inválido em {name}")
            records[name] = rows
        if sum(map(len, records.values())) != manifest["record_count"]:
            raise ValueError("A contagem geral diverge do manifesto")
        return records


def write_import(output, records):
    with os.fdopen(os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600),
                   "w", encoding="utf-8") as sql:
        sql.write("""BEGIN;
SET LOCAL standard_conforming_strings = on;
CREATE SCHEMA IF NOT EXISTS bzgym_import;
REVOKE ALL ON SCHEMA bzgym_import FROM PUBLIC;
CREATE TABLE IF NOT EXISTS bzgym_import.records (
    entity text NOT NULL,
    record_id text NOT NULL,
    payload jsonb NOT NULL,
    PRIMARY KEY (entity, record_id)
);
REVOKE ALL ON TABLE bzgym_import.records FROM PUBLIC;
""")
        for entity, rows in sorted(records.items()):
            for start in range(0, len(rows), 100):
                values = []
                for row in rows[start:start + 100]:
                    payload = json.dumps(row, ensure_ascii=False, allow_nan=False)
                    values.append(
                        f"({sql_text(entity)}, {sql_text(row['id'])}, {sql_text(payload)}::jsonb)"
                    )
                sql.write("INSERT INTO bzgym_import.records (entity, record_id, payload) VALUES\n")
                sql.write(",\n".join(values))
                sql.write(
                    "\nON CONFLICT (entity, record_id) DO UPDATE SET payload = EXCLUDED.payload;\n"
                )
        sql.write("COMMIT;\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", type=Path)
    parser.add_argument("sql", type=Path)
    args = parser.parse_args()
    records = records_from_backup(args.backup)
    write_import(args.sql, records)
    print(f"{sum(map(len, records.values()))} registros em {len(records)} entidades")


if __name__ == "__main__":
    main()
