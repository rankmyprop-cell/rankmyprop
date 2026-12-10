# Strict Change & Approval Rules

## 1. Zero Unauthorized Changes (Strict Ask-Before-Edit Policy)
- **DO NOT** edit, create, delete, or modify any file in this repository without first explaining the proposed change to the user and receiving explicit approval.
- **DO NOT** run build commands, migrations, or scripts that alter codebase files or git state unless explicitly requested.

## 2. Minimal, Surgical Scope
- **ONLY** change the exact file, lines, or component that the user explicitly requests.
- **NEVER** perform opportunistic refactoring, unsolicited styling changes, dependency updates, or "cleanup" outside the exact scope defined by the user.
- If an additional change seems necessary, report it first as a recommendation and wait for the user to approve before taking any action.

## 3. Pre-Change Proposal Protocol
Before making any edit:
1. State the exact file path(s) to be modified.
2. Show or explain the exact changes (diff or summary) that will be applied.
3. Wait for the user's confirmation before executing the edit.

## 4. Git & Production Guard
- Never commit or push to remote Git branches unless the user explicitly types a command to commit or push.
- Never push untested code to `origin/main`.
