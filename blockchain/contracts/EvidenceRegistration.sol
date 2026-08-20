// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract EvidenceRegistration {

    struct Evidence {
        string evidenceId;
        string sha256Hash;
        string aiResult;
        uint256 aiConfidence;
        address uploader;
        uint256 timestamp;
        bool exists;
    }

    struct CustodyEvent {
        string action;
        address performedBy;
        uint256 timestamp;
        bytes32 eventHash;
    }

    // =========================
    // Authorization
    // =========================

    address public owner;

    mapping(address => bool) public authorizedWriters;

    event WriterAuthorized(
        address indexed writer,
        address indexed authorizedBy
    );

    event WriterRevoked(
        address indexed writer,
        address indexed revokedBy
    );

    modifier onlyOwner() {
        require(
            msg.sender == owner,
            "Only owner can perform this action"
        );
        _;
    }

    modifier onlyAuthorized() {
        require(
            authorizedWriters[msg.sender],
            "Not authorized to write"
        );
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedWriters[msg.sender] = true;
    }

    function authorizeWriter(
        address _writer
    ) external onlyOwner {
        require(
            _writer != address(0),
            "Invalid writer address"
        );

        authorizedWriters[_writer] = true;

        emit WriterAuthorized(
            _writer,
            msg.sender
        );
    }

    function revokeWriter(
        address _writer
    ) external onlyOwner {
        require(
            _writer != owner,
            "Owner cannot be revoked"
        );

        authorizedWriters[_writer] = false;

        emit WriterRevoked(
            _writer,
            msg.sender
        );
    }

    // =========================
    // Evidence storage
    // =========================

    mapping(string => Evidence) private evidenceRecords;
    mapping(string => CustodyEvent[]) private custodyEvents;

    string[] private evidenceIds;

    event EvidenceRegistered(
        string evidenceId,
        string sha256Hash,
        string aiResult,
        uint256 aiConfidence,
        address uploader,
        uint256 timestamp
    );

    event CustodyEventRegistered(
        string evidenceId,
        string action,
        address performedBy,
        uint256 timestamp,
        bytes32 eventHash
    );

    // =========================
    // Evidence registration
    // =========================

    function registerEvidence(
        string memory _evidenceId,
        string memory _sha256Hash,
        string memory _aiResult,
        uint256 _aiConfidence
    ) public onlyAuthorized {
        require(
            !evidenceRecords[_evidenceId].exists,
            "Evidence already registered"
        );

        evidenceRecords[_evidenceId] = Evidence({
            evidenceId: _evidenceId,
            sha256Hash: _sha256Hash,
            aiResult: _aiResult,
            aiConfidence: _aiConfidence,
            uploader: msg.sender,
            timestamp: block.timestamp,
            exists: true
        });

        evidenceIds.push(_evidenceId);

        emit EvidenceRegistered(
            _evidenceId,
            _sha256Hash,
            _aiResult,
            _aiConfidence,
            msg.sender,
            block.timestamp
        );
    }

    // =========================
    // Evidence verification
    // =========================

    function getEvidence(
        string memory _evidenceId
    ) public view returns (
        string memory sha256Hash,
        string memory aiResult,
        uint256 aiConfidence,
        address uploader,
        uint256 timestamp
    ) {
        require(
            evidenceRecords[_evidenceId].exists,
            "Evidence not found"
        );

        Evidence memory e =
            evidenceRecords[_evidenceId];

        return (
            e.sha256Hash,
            e.aiResult,
            e.aiConfidence,
            e.uploader,
            e.timestamp
        );
    }

    function verifyEvidence(
        string memory _evidenceId,
        string memory _currentHash
    ) public view returns (bool matches) {
        require(
            evidenceRecords[_evidenceId].exists,
            "Evidence not found"
        );

        return
            keccak256(
                bytes(
                    evidenceRecords[_evidenceId].sha256Hash
                )
            ) ==
            keccak256(
                bytes(_currentHash)
            );
    }

    // =========================
    // Chain of custody
    // =========================

    function registerCustodyEvent(
        string memory _evidenceId,
        string memory _action,
        bytes32 _eventHash
    ) public onlyAuthorized {
        require(
            evidenceRecords[_evidenceId].exists,
            "Evidence not found"
        );

        custodyEvents[_evidenceId].push(
            CustodyEvent({
                action: _action,
                performedBy: msg.sender,
                timestamp: block.timestamp,
                eventHash: _eventHash
            })
        );

        emit CustodyEventRegistered(
            _evidenceId,
            _action,
            msg.sender,
            block.timestamp,
            _eventHash
        );
    }

    function getCustodyEventCount(
        string memory _evidenceId
    ) public view returns (uint256) {
        require(
            evidenceRecords[_evidenceId].exists,
            "Evidence not found"
        );

        return custodyEvents[_evidenceId].length;
    }

    function getCustodyEvent(
        string memory _evidenceId,
        uint256 _index
    ) public view returns (
        string memory action,
        address performedBy,
        uint256 timestamp,
        bytes32 eventHash
    ) {
        require(
            evidenceRecords[_evidenceId].exists,
            "Evidence not found"
        );

        require(
            _index < custodyEvents[_evidenceId].length,
            "Custody event not found"
        );

        CustodyEvent memory eventRecord =
            custodyEvents[_evidenceId][_index];

        return (
            eventRecord.action,
            eventRecord.performedBy,
            eventRecord.timestamp,
            eventRecord.eventHash
        );
    }

    function getTotalEvidenceCount()
        public
        view
        returns (uint256)
    {
        return evidenceIds.length;
    }
}
