const PREFIX = "forensic_pending_custody_v1:";

function storageKey(userId) {

    if (!userId) {
        throw new Error("Authenticated user ID required");
    }

    return PREFIX + userId;

}

export function getPendingCustody(userId) {

    const raw = sessionStorage.getItem(
        storageKey(userId)
    );

    if (!raw) return null;

    const request = JSON.parse(raw);

    if (
        !request.request_id ||
        !request.evidence_id ||
        !request.action
    ) {
        throw new Error("Invalid saved custody request");
    }

    return request;

}

export function prepareCustodyRequest(userId, data) {

    const existing = getPendingCustody(userId);

    if (existing) {

        const sameOperation =
            existing.evidence_id === data.evidence_id &&
            existing.action === data.action &&
            existing.notes === data.notes &&
            existing.transferred_to === data.transferred_to;

        if (!sameOperation) {
            throw new Error(
                "Resolve the pending custody request first."
            );
        }

        return existing;

    }

    const request = {
        ...data,
        request_id: crypto.randomUUID()
    };

    sessionStorage.setItem(
        storageKey(userId),
        JSON.stringify(request)
    );

    return request;

}

export function clearPendingCustody(userId, requestId) {

    const existing = getPendingCustody(userId);

    if (existing?.request_id === requestId) {

        sessionStorage.removeItem(
            storageKey(userId)
        );

    }

}
