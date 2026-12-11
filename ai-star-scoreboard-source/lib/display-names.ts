type Row = Record<string, unknown>;

const ownerEmail = "saintrv@hanmail.net";
const ownerId = "9dce5b87-0e3d-4625-9df3-2752c6586d6f";

/** Resolve the owner's legacy label without rewriting audit records or timestamps. */
export function withCurrentDisplayNames<T extends Row>(row: T): T {
  const result: Row = { ...row };
  const identities = [
    ["created_by_name", "created_by_email", "created_by_user_id"],
    ["updated_by_name", "updated_by_email", "updated_by_user_id"],
    ["changed_by_name", "changed_by_email", "changed_by_user_id"],
    ["reviewed_by_name", "reviewed_by_email", "reviewed_by_user_id"],
    ["actor_name", "actor_email", "actor_id"],
  ];
  for (const [name, email, id] of identities) {
    if (
      result[name] === "관리자" &&
      (String(result[email] ?? "").trim().toLowerCase() === ownerEmail ||
        result[id] === ownerId)
    ) {
      result[name] = "윤여찬";
    }
  }
  if (row.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)) {
    result.snapshot = withCurrentDisplayNames(row.snapshot as Row);
  }
  return result as T;
}
