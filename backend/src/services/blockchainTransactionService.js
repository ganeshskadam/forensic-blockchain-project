const { wallet, provider } = require("../blockchain");

let transactionQueue = Promise.resolve();

function executeBlockchainTransaction(
    sendTransaction,
    options = {}
) {

    const operation = transactionQueue.then(async () => {

        let tx = null;
        let receipt = null;

        try {



            const address = await wallet.getAddress();

            const nonceHex = await provider.send(
                "eth_getTransactionCount",
                [address, "pending"]
            );

            const nonce = Number(BigInt(nonceHex));

            console.log("Blockchain pending nonce:", nonce);

            tx = await sendTransaction(nonce);

            console.log(
                "Blockchain transaction submitted:",
                tx.hash
            );

            let journalError = null;

            if (typeof options.onSubmitted === "function") {

                try {

                    await options.onSubmitted(tx);

                } catch (error) {

                    journalError = error;

                    console.error(
                        "Transaction journal update failed:",
                        error.message
                    );

                }

            }

            receipt = await tx.wait();

            if (!receipt || receipt.status !== 1) {

                throw new Error(
                    "Blockchain transaction confirmation failed"
                );

            }

            console.log(
                "Blockchain confirmed in block:",
                receipt.blockNumber
            );

            if (journalError) {
                throw journalError;
            }

            return { tx, receipt };

        } catch (error) {



            if (tx) {
                error.blockchainTxHash = tx.hash;
            }

            if (receipt) {
                error.blockchainReceipt = receipt;
            }

            console.error(
                "Blockchain transaction failed:",
                error.reason ||
                error.shortMessage ||
                error.message
            );

            throw error;

        }

    });

    transactionQueue = operation.catch(() => {});

    return operation;

}

module.exports = {
    executeBlockchainTransaction
};
