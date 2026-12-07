const { provider, contract, wallet } = require("../blockchain");

function requireCheck(condition, message) {

    if (!condition) {
        throw new Error(message);
    }

}

function normalize(value) {

    return String(value).toLowerCase();

}

async function verifyCustodyTransaction(
    journal,
    txHash,
    expectedEventIndex
) {

    requireCheck(
        /^0x[a-fA-F0-9]{64}$/.test(txHash),
        "Invalid transaction hash"
    );

    requireCheck(
        /^[a-f0-9]{64}$/.test(journal.event_hash),
        "Invalid custody event hash"
    );

    requireCheck(
        expectedEventIndex != null &&
        BigInt(expectedEventIndex) >= 0n,
        "Invalid expected custody event index"
    );

    const contractAddress =
        normalize(await contract.getAddress());

    const walletAddress =
        normalize(await wallet.getAddress());

    requireCheck(
        normalize(journal.contract_address) === contractAddress,
        "Journal contract address mismatch"
    );

    if (journal.blockchain_tx_hash) {

        requireCheck(
            normalize(journal.blockchain_tx_hash) === normalize(txHash),
            "Journal transaction hash mismatch"
        );

    }

    const tx = await provider.getTransaction(txHash);

    const receipt =
        await provider.getTransactionReceipt(txHash);

    requireCheck(
        tx && receipt,
        "Blockchain transaction or receipt not found"
    );

    requireCheck(
        receipt.status === 1,
        "Blockchain transaction was unsuccessful"
    );

    requireCheck(
        normalize(receipt.hash) === normalize(txHash),
        "Receipt transaction hash mismatch"
    );

    requireCheck(
        tx.to &&
        normalize(tx.to) === contractAddress &&
        receipt.to &&
        normalize(receipt.to) === contractAddress,
        "Transaction contract mismatch"
    );

    requireCheck(
        normalize(tx.from) === walletAddress &&
        normalize(receipt.from) === walletAddress,
        "Transaction sender mismatch"
    );

    const expectedHash =
        "0x" + journal.event_hash;

    const decoded =
        contract.interface.parseTransaction({
            data: tx.data,
            value: tx.value
        });

    requireCheck(
        decoded &&
        decoded.name === "registerCustodyEvent",
        "Unexpected blockchain function"
    );

    requireCheck(
        decoded.args[0] === journal.evidence_id,
        "Transaction evidence ID mismatch"
    );

    requireCheck(
        decoded.args[1] === journal.action,
        "Transaction custody action mismatch"
    );

    requireCheck(
        normalize(decoded.args[2]) === expectedHash,
        "Transaction custody hash mismatch"
    );

    const matchingEvents = [];

    for (const log of receipt.logs) {

        if (normalize(log.address) !== contractAddress) {
            continue;
        }

        let parsed;

        try {

            parsed = contract.interface.parseLog({
                topics: log.topics,
                data: log.data
            });

        } catch {

            continue;

        }

        if (
            parsed &&
            parsed.name === "CustodyEventRegistered"
        ) {

            matchingEvents.push(parsed);

        }

    }

    requireCheck(
        matchingEvents.length === 1,
        "Expected exactly one custody registration event"
    );

    const event = matchingEvents[0];

    requireCheck(
        event.args[0] === journal.evidence_id,
        "Event evidence ID mismatch"
    );

    requireCheck(
        event.args[1] === journal.action,
        "Event custody action mismatch"
    );

    requireCheck(
        normalize(event.args[2]) === walletAddress,
        "Event sender mismatch"
    );

    requireCheck(
        normalize(event.args[4]) === expectedHash,
        "Event SHA-256 hash mismatch"
    );

    const block = await provider.getBlock(
        receipt.blockNumber
    );

    requireCheck(
        block &&
        normalize(block.hash) === normalize(receipt.blockHash),
        "Blockchain block mismatch"
    );

    requireCheck(
        BigInt(block.timestamp) === BigInt(event.args[3]),
        "Blockchain event timestamp mismatch"
    );

    // Verify custody count at the transaction block.
    const countAtBlock =
        await contract.getCustodyEventCount(
            journal.evidence_id,
            { blockTag: receipt.blockNumber }
        );

    const eventIndex =
        BigInt(expectedEventIndex);

    requireCheck(
        BigInt(countAtBlock) === eventIndex + 1n,
        "Unexpected custody sequence at transaction block"
    );

    const countBeforeBlock =
        await contract.getCustodyEventCount(
            journal.evidence_id,
            { blockTag: receipt.blockNumber - 1 }
        );

    requireCheck(
        BigInt(countBeforeBlock) === eventIndex,
        "Custody sequence before transaction mismatch"
    );

    const storedEvent =
        await contract.getCustodyEvent(
            journal.evidence_id,
            eventIndex,
            { blockTag: receipt.blockNumber }
        );

    requireCheck(
        storedEvent.action === journal.action,
        "Stored custody action mismatch"
    );

    requireCheck(
        normalize(storedEvent.eventHash) === expectedHash,
        "Stored custody hash mismatch"
    );

    requireCheck(
        normalize(storedEvent.performedBy) === walletAddress,
        "Stored custody sender mismatch"
    );

    requireCheck(
        BigInt(storedEvent.timestamp) === BigInt(block.timestamp),
        "Stored custody timestamp mismatch"
    );

    return {

        txHash: receipt.hash,

        blockNumber: receipt.blockNumber,

        eventIndex: eventIndex.toString(),

        timestamp: new Date(
            Number(block.timestamp) * 1000
        ).toISOString(),

        eventHash: journal.event_hash,

        verified: true

    };

}

module.exports = {
    verifyCustodyTransaction
};
