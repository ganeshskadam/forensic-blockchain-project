let custodyQueue = Promise.resolve();

function executeCustodyOperation(operation) {

    const result = custodyQueue.then(
        () => operation()
    );

    custodyQueue = result.catch(() => {});

    return result;

}

module.exports = {
    executeCustodyOperation
};
