#!/usr/bin/env python3
"""
Convertit une ancienne base SQLite ESTM Entraide (InfinityFree PHP: data/glar*.sqlite)
en fichier JSON compatible avec « Administration > Sécurité > Restaurer sauvegarde »
(ou directement data/estm-db.json).

Usage:
  python3 scripts/import-sqlite.py chemin/vers/glar.sqlite [chemin/vers/data/uploads] [-o estm-entraide-backup.json]
"""

import argparse
import base64
import json
import os
import sqlite3
import sys
from typing import Any, Dict, List, Optional


def table_exists(conn: sqlite3.Connection, name: str) -> bool:
    cur = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
    )
    return cur.fetchone() is not None


def fetch_rows(conn: sqlite3.Connection, sql: str) -> List[Dict[str, Any]]:
    cur = conn.execute(sql)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, row)) for row in cur.fetchall()]


def safe_rows(conn: sqlite3.Connection, table: str, order: str = "id") -> List[Dict[str, Any]]:
    if not table_exists(conn, table):
        return []
    try:
        return fetch_rows(conn, f"SELECT * FROM {table} ORDER BY {order}")
    except sqlite3.Error:
        return fetch_rows(conn, f"SELECT * FROM {table}")


def read_upload_b64(uploads_dir: Optional[str], stored_name: str) -> Optional[str]:
    if not uploads_dir or not stored_name:
        return None
    safe = os.path.basename(stored_name)
    path = os.path.join(uploads_dir, safe)
    if not os.path.isfile(path):
        return None
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Importe une base SQLite ESTM Entraide (PHP) vers le format JSON PWA."
    )
    parser.add_argument("sqlite_path", help="Chemin vers le fichier glar.sqlite ou glar-xxxx.sqlite")
    parser.add_argument(
        "uploads_dir",
        nargs="?",
        default=None,
        help="Dossier optionnel contenant les fichiers uploadés (ex: data/uploads)",
    )
    parser.add_argument(
        "-o",
        "--output",
        default="estm-entraide-backup.json",
        help="Fichier JSON de sortie (défaut: estm-entraide-backup.json)",
    )
    args = parser.parse_args()

    if not os.path.isfile(args.sqlite_path):
        print(f"Erreur : fichier introuvable : {args.sqlite_path}", file=sys.stderr)
        return 1

    conn = sqlite3.connect(args.sqlite_path)
    try:
        raw_users = safe_rows(conn, "users", "id")
        users = []
        for u in raw_users:
            users.append(
                {
                    "id": int(u["id"]),
                    "email": str(u.get("email") or "").strip().lower(),
                    "name": str(u.get("name") or "").strip(),
                    "password_hash": str(u.get("password_hash") or ""),
                    "role": str(u.get("role") or "student"),
                    "bio": str(u.get("bio") or ""),
                    "klass": str(u.get("klass") or ""),
                    "level": str(u.get("level") or "L3"),
                    "filiere": str(u.get("filiere") or ""),
                    "status": str(u.get("status") or ("suspended" if u.get("active") == 0 else "active")),
                    "status_reason": str(u.get("status_reason") or ""),
                    "status_until": int(u.get("status_until") or 0),
                    "must_change_password": int(u.get("must_change_password") or 0),
                    "journal_poster": int(u.get("journal_poster") or 0),
                    "staff_role": str(u.get("staff_role") or ""),
                    "staff_ok": int(u.get("staff_ok") if u.get("staff_ok") is not None else 1),
                    "created_at": int(u.get("created_at") or 0),
                    "last_login": int(u["last_login"]) if u.get("last_login") is not None else None,
                }
            )

        filieres = [
            {
                "code": str(r["code"]),
                "name": str(r["name"]),
                "sort": int(r.get("sort") or 0),
            }
            for r in safe_rows(conn, "filieres", "sort, code")
        ]

        promotions = [
            {
                "code": str(r["code"]),
                "level": str(r["level"]),
                "filiere": str(r.get("filiere") or ""),
                "name": str(r["name"]),
                "logo": str(r.get("logo") or ""),
                "sort": int(r.get("sort") or 0),
            }
            for r in safe_rows(conn, "promotions", "sort, code")
        ]

        classes = [
            {
                "id": int(r["id"]),
                "promo": str(r["promo"]),
                "name": str(r["name"]),
                "sort": int(r.get("sort") or 0),
            }
            for r in safe_rows(conn, "classes", "sort, id")
        ]

        subjects = [
            {
                "id": int(r["id"]),
                "name": str(r["name"]),
                "description": str(r.get("description") or ""),
                "hue": int(r.get("hue") or 0),
                "sort": int(r.get("sort") or 0),
                "level": str(r.get("level") or "L3"),
            }
            for r in safe_rows(conn, "subjects", "sort, id")
        ]

        user_subjects = [
            {
                "user_id": int(r["user_id"]),
                "subject_id": int(r["subject_id"]),
                "kind": str(r["kind"]),
            }
            for r in safe_rows(conn, "user_subjects", "user_id, subject_id")
        ]

        posts = [
            {
                "id": int(r["id"]),
                "user_id": int(r["user_id"]),
                "type": str(r["type"]),
                "subject_id": int(r["subject_id"]) if r.get("subject_id") is not None else None,
                "title": str(r["title"]),
                "body": str(r.get("body") or ""),
                "url": str(r.get("url") or ""),
                "solved": int(r.get("solved") or 0),
                "accepted_reply_id": int(r["accepted_reply_id"]) if r.get("accepted_reply_id") is not None else None,
                "pinned": int(r.get("pinned") or 0),
                "level": str(r.get("level") or "L3"),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "posts", "id")
        ]

        replies = [
            {
                "id": int(r["id"]),
                "post_id": int(r["post_id"]),
                "user_id": int(r["user_id"]),
                "body": str(r["body"]),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "replies", "id")
        ]

        likes = [
            {
                "user_id": int(r["user_id"]),
                "target_type": str(r["target_type"]),
                "target_id": int(r["target_id"]),
            }
            for r in safe_rows(conn, "likes", "user_id")
        ]

        workgroups = [
            {
                "id": int(r["id"]),
                "name": str(r["name"]),
                "subject_id": int(r["subject_id"]) if r.get("subject_id") is not None else None,
                "goal": str(r.get("goal") or ""),
                "deadline": str(r.get("deadline") or ""),
                "owner_id": int(r["owner_id"]),
                "level": str(r.get("level") or "L3"),
                "visibility": str(r.get("visibility") or "private"),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "workgroups", "id")
        ]

        group_members = [
            {
                "group_id": int(r["group_id"]),
                "user_id": int(r["user_id"]),
                "joined_at": int(r.get("joined_at") or 0),
            }
            for r in safe_rows(conn, "group_members", "group_id, user_id")
        ]

        group_invites = [
            {
                "group_id": int(r["group_id"]),
                "user_id": int(r["user_id"]),
                "invited_by": int(r["invited_by"]),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "group_invites", "group_id, user_id")
        ]

        tasks = [
            {
                "id": int(r["id"]),
                "group_id": int(r["group_id"]),
                "text": str(r["text"]),
                "done": int(r.get("done") or 0),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "tasks", "id")
        ]

        messages = [
            {
                "id": int(r["id"]),
                "scope": str(r["scope"]),
                "user_id": int(r["user_id"]),
                "body": str(r["body"]),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "messages", "id")
        ]

        shop_items = [
            {
                "id": int(r["id"]),
                "user_id": int(r["user_id"]),
                "title": str(r["title"]),
                "body": str(r.get("body") or ""),
                "price": str(r.get("price") or ""),
                "whatsapp": str(r.get("whatsapp") or ""),
                "created_at": int(r.get("created_at") or 0),
                "expires_at": int(r.get("expires_at") or 0),
            }
            for r in safe_rows(conn, "shop_items", "id")
        ]

        shop_likes = [
            {"item_id": int(r["item_id"]), "user_id": int(r["user_id"])}
            for r in safe_rows(conn, "shop_likes", "item_id, user_id")
        ]

        journal_posts = [
            {
                "id": int(r["id"]),
                "title": str(r["title"]),
                "category": str(r.get("category") or "actualite"),
                "body": str(r.get("body") or ""),
                "created_at": int(r.get("created_at") or 0),
                "author_id": int(r.get("author_id") or 0),
            }
            for r in safe_rows(conn, "journal_posts", "id")
        ]

        figures = [
            {
                "id": int(r["id"]),
                "name": str(r["name"]),
                "role": str(r.get("role") or ""),
                "category": str(r.get("category") or "prof"),
                "quote": str(r.get("quote") or ""),
                "created_at": int(r.get("created_at") or 0),
                "author_id": int(r.get("author_id") or 0),
            }
            for r in safe_rows(conn, "figures", "id")
        ]

        vote_elections = [
            {
                "id": int(r["id"]),
                "title": str(r["title"]),
                "status": str(r.get("status") or "draft"),
                "proclaimed": int(r.get("proclaimed") or 0),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "vote_elections", "id")
        ]

        vote_candidates = [
            {
                "id": int(r["id"]),
                "election_id": int(r["election_id"]),
                "name": str(r["name"]),
                "klass": str(r.get("klass") or ""),
                "slogan": str(r.get("slogan") or ""),
                "program": str(r.get("program") or ""),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "vote_candidates", "id")
        ]

        vote_voters = [
            {
                "election_id": int(r["election_id"]),
                "user_id": int(r["user_id"]),
                "voted_at": int(r.get("voted_at") or 0),
            }
            for r in safe_rows(conn, "vote_voters", "election_id, user_id")
        ]

        vote_ballots = [
            {
                "token": str(r["token"]),
                "election_id": int(r["election_id"]),
                "candidate_id": int(r["candidate_id"]),
            }
            for r in safe_rows(conn, "vote_ballots", "token")
        ]

        guichet_threads = [
            {
                "id": int(r["id"]),
                "user_id": int(r["user_id"]),
                "desk": str(r["desk"]),
                "subject": str(r["subject"]),
                "status": str(r.get("status") or "open"),
                "last_from": str(r.get("last_from") or "student"),
                "created_at": int(r.get("created_at") or 0),
                "updated_at": int(r.get("updated_at") or 0),
            }
            for r in safe_rows(conn, "guichet_threads", "id")
        ]

        guichet_msgs = [
            {
                "id": int(r["id"]),
                "thread_id": int(r["thread_id"]),
                "user_id": int(r["user_id"]),
                "from_staff": int(r.get("from_staff") or 0),
                "body": str(r["body"]),
                "created_at": int(r.get("created_at") or 0),
                "edited_at": int(r.get("edited_at") or 0),
                "cancelled_at": int(r.get("cancelled_at") or 0),
            }
            for r in safe_rows(conn, "guichet_msgs", "id")
        ]

        guichet_hidden = [
            {"thread_id": int(r["thread_id"]), "user_id": int(r["user_id"])}
            for r in safe_rows(conn, "guichet_hidden", "thread_id, user_id")
        ]

        guichet_faq = [
            {
                "id": int(r["id"]),
                "desk": str(r["desk"]),
                "question": str(r["question"]),
                "answer": str(r["answer"]),
                "author_id": int(r.get("author_id") or 0),
                "created_at": int(r.get("created_at") or 0),
                "edited_at": int(r.get("edited_at") or 0),
                "deleted_at": int(r.get("deleted_at") or 0),
                "deleted_by": int(r.get("deleted_by") or 0),
            }
            for r in safe_rows(conn, "guichet_faq", "id")
        ]

        faq_history = [
            {
                "id": int(r["id"]),
                "faq_id": int(r["faq_id"]),
                "question": str(r["question"]),
                "answer": str(r["answer"]),
                "by_id": int(r.get("by_id") or 0),
                "at": int(r.get("at") or 0),
            }
            for r in safe_rows(conn, "faq_history", "id")
        ]

        sugg_msgs = [
            {
                "id": int(r["id"]),
                "user_id": int(r["user_id"]),
                "from_admin": int(r.get("from_admin") or 0),
                "body": str(r["body"]),
                "created_at": int(r.get("created_at") or 0),
                "seen": int(r.get("seen") or 0),
                "cancelled_at": int(r.get("cancelled_at") or 0),
            }
            for r in safe_rows(conn, "sugg_msgs", "id")
        ]

        sugg_clear = [
            {
                "owner_id": int(r["owner_id"]),
                "viewer_id": int(r["viewer_id"]),
                "upto_id": int(r["upto_id"]),
            }
            for r in safe_rows(conn, "sugg_clear", "owner_id, viewer_id")
        ]

        sugg_arch = [
            {"owner_id": int(r["owner_id"]), "at": int(r["at"])}
            for r in safe_rows(conn, "sugg_arch", "owner_id")
        ]

        events = [
            {
                "id": int(r["id"]),
                "title": str(r["title"]),
                "place": str(r.get("place") or ""),
                "note": str(r.get("note") or ""),
                "starts_at": int(r["starts_at"]),
                "author_id": int(r.get("author_id") or 0),
                "reminded": int(r.get("reminded") or 0),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "events", "id")
        ]

        team_tasks = [
            {
                "id": int(r["id"]),
                "title": str(r["title"]),
                "note": str(r.get("note") or ""),
                "assignee_id": int(r.get("assignee_id") or 0),
                "due": str(r.get("due") or ""),
                "status": str(r.get("status") or "todo"),
                "author_id": int(r.get("author_id") or 0),
                "created_at": int(r.get("created_at") or 0),
                "done_at": int(r.get("done_at") or 0),
            }
            for r in safe_rows(conn, "team_tasks", "id")
        ]

        notifications = [
            {
                "id": int(r["id"]),
                "user_id": int(r["user_id"]),
                "kind": str(r.get("kind") or ""),
                "title": str(r["title"]),
                "body": str(r.get("body") or ""),
                "url": str(r.get("url") or ""),
                "created_at": int(r.get("created_at") or 0),
                "read_at": int(r.get("read_at") or 0),
                "n": int(r.get("n") or 1),
            }
            for r in safe_rows(conn, "notifications", "id")
        ]

        notif_once = [
            {"k": str(r["k"]), "created_at": int(r.get("created_at") or 0)}
            for r in safe_rows(conn, "notif_once", "k")
        ]

        survey_resp = []
        for r in safe_rows(conn, "survey_resp", "user_id"):
            try:
                ans = json.loads(str(r.get("answers") or "{}"))
            except Exception:
                ans = {}
            survey_resp.append(
                {
                    "user_id": int(r["user_id"]),
                    "promo": str(r.get("promo") or ""),
                    "answers": ans,
                    "created_at": int(r.get("created_at") or 0),
                    "updated_at": int(r.get("updated_at") or 0),
                }
            )

        password_resets = [
            {
                "user_id": int(r["user_id"]),
                "code_hash": str(r["code_hash"]),
                "code_plain": str(r.get("code_plain") or ""),
                "attempts": int(r.get("attempts") or 0),
                "created_at": int(r.get("created_at") or 0),
                "expires_at": int(r.get("expires_at") or 0),
            }
            for r in safe_rows(conn, "password_resets", "user_id")
        ]

        security_log = [
            {
                "id": int(r["id"]),
                "ts": int(r.get("ts") or 0),
                "ip": str(r.get("ip") or ""),
                "kind": str(r["kind"]),
                "detail": str(r.get("detail") or ""),
                "user_id": int(r.get("user_id") or 0),
            }
            for r in safe_rows(conn, "security_log", "id")
        ]

        audit_log = [
            {
                "id": int(r["id"]),
                "actor_id": int(r["actor_id"]),
                "actor_name": str(r["actor_name"]),
                "promo": str(r.get("promo") or ""),
                "action": str(r["action"]),
                "detail": str(r.get("detail") or ""),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "audit_log", "id")
        ]

        ai_chat = [
            {
                "id": int(r["id"]),
                "user_id": int(r["user_id"]),
                "role": str(r["role"]),
                "body": str(r["body"]),
                "created_at": int(r.get("created_at") or 0),
            }
            for r in safe_rows(conn, "ai_chat", "id")
        ]

        ai_usage = [
            {"user_id": int(r["user_id"]), "day": str(r["day"]), "n": int(r.get("n") or 0)}
            for r in safe_rows(conn, "ai_usage", "user_id, day")
        ]

        year_archives = [
            {
                "id": int(r["id"]),
                "year": str(r["year"]),
                "next_year": str(r.get("next_year") or ""),
                "closed_at": int(r.get("closed_at") or 0),
                "admin_id": int(r.get("admin_id") or 0),
                "n_pass": int(r.get("n_pass") or 0),
                "n_rep": int(r.get("n_rep") or 0),
                "n_grad": int(r.get("n_grad") or 0),
            }
            for r in safe_rows(conn, "year_archives", "id")
        ]

        year_students = [
            {
                "id": int(r["id"]),
                "archive_id": int(r["archive_id"]),
                "user_id": int(r["user_id"]),
                "name": str(r["name"]),
                "email": str(r.get("email") or ""),
                "from_promo": str(r.get("from_promo") or ""),
                "from_name": str(r.get("from_name") or ""),
                "from_class": str(r.get("from_class") or ""),
                "outcome": str(r["outcome"]),
                "to_promo": str(r.get("to_promo") or ""),
                "to_name": str(r.get("to_name") or ""),
                "from_role": str(r.get("from_role") or "student"),
                "from_status": str(r.get("from_status") or "active"),
            }
            for r in safe_rows(conn, "year_students", "id")
        ]

        settings: Dict[str, str] = {}
        for r in safe_rows(conn, "settings", "key"):
            settings[str(r["key"])] = str(r["value"])

        files = []
        file_sources = [
            ("resource_files", "post_id", lambda r: "resource"),
            ("message_files", "message_id", lambda r: "message"),
            ("shop_files", "item_id", lambda r: "shop"),
            ("journal_files", "post_id", lambda r: "journal"),
            ("figure_files", "figure_id", lambda r: "figure"),
            (
                "vote_files",
                "candidate_id",
                lambda r: "vote_pdf" if str(r.get("ext") or "").lower() == "pdf" else "vote_photo",
            ),
        ]
        skipped_files = 0
        for tbl, fk_col, owner_type_fn in file_sources:
            for r in safe_rows(conn, tbl, "id"):
                stored = str(r.get("stored") or "")
                b64 = read_upload_b64(args.uploads_dir, stored)
                if b64 is None:
                    skipped_files += 1
                    continue
                files.append(
                    {
                        "id": stored,
                        "owner_type": owner_type_fn(r),
                        "owner_id": int(r[fk_col]),
                        "user_id": int(r["user_id"]),
                        "name": str(r["name"]),
                        "ext": str(r["ext"]),
                        "mime": str(r["mime"]),
                        "kind": str(r["kind"]),
                        "size": int(r["size"]),
                        "data_base64": b64,
                        "created_at": int(r.get("created_at") or 0),
                    }
                )

        db_out = {
            "seq": {},
            "users": users,
            "filieres": filieres,
            "promotions": promotions,
            "classes": classes,
            "subjects": subjects,
            "user_subjects": user_subjects,
            "posts": posts,
            "replies": replies,
            "likes": likes,
            "workgroups": workgroups,
            "group_members": group_members,
            "group_invites": group_invites,
            "tasks": tasks,
            "messages": messages,
            "shop_items": shop_items,
            "shop_likes": shop_likes,
            "journal_posts": journal_posts,
            "figures": figures,
            "vote_elections": vote_elections,
            "vote_candidates": vote_candidates,
            "vote_voters": vote_voters,
            "vote_ballots": vote_ballots,
            "guichet_threads": guichet_threads,
            "guichet_msgs": guichet_msgs,
            "guichet_hidden": guichet_hidden,
            "guichet_faq": guichet_faq,
            "faq_history": faq_history,
            "sugg_msgs": sugg_msgs,
            "sugg_clear": sugg_clear,
            "sugg_arch": sugg_arch,
            "events": events,
            "team_tasks": team_tasks,
            "notifications": notifications,
            "notif_once": notif_once,
            "survey_resp": survey_resp,
            "password_resets": password_resets,
            "security_log": security_log,
            "audit_log": audit_log,
            "ai_chat": ai_chat,
            "ai_usage": ai_usage,
            "year_archives": year_archives,
            "year_students": year_students,
            "login_attempts": [],
            "settings": settings,
            "files": files,
        }

        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(db_out, f, ensure_ascii=False, indent=2)

        print(
            f"Export réussi -> {args.output}\n"
            f"  Utilisateurs : {len(users)}\n"
            f"  Promotions   : {len(promotions)} | Matières : {len(subjects)}\n"
            f"  Publications : {len(posts)} | Messages : {len(messages)} | Groupes : {len(workgroups)}\n"
            f"  Fichiers     : {len(files)}"
            + (f" ({skipped_files} ignorés car dossier uploads absent/introuvable)" if skipped_files else "")
        )
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
