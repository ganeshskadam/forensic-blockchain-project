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

    mapping(string => Evidence) private evidenceRecords;
    string[] private evidenceIds;

    event EvidenceRegistered(
        string evidenceId,
        string sha256Hash,
        string aiResult,
        uint256 aiConfidence,
        address uploader,
        uint256 timestamp
    );

    function registerEvidence(
        string memory _evidenceId,
        string memory _sha256Hash,
        string memory _aiResult,
        uint256 _aiConfidence
    ) public {
        require(!evidenceRecords[_evidenceId].exists, "Evidence already registered");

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

    function getEvidence(string memory _evidenceId) public view returns (
        string memory sha256Hash,
        string memory aiResult,
        uint256 aiConfidence,
        address uploader,
        uint256 timestamp
    ) {
        require(evidenceRecords[_evidenceId].exists, "Evidence not found");

        Evidence memory e = evidenceRecords[_evidenceId];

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
        require(evidenceRecords[_evidenceId].exists, "Evidence not found");

        return keccak256(bytes(evidenceRecords[_evidenceId].sha256Hash))
            == keccak256(bytes(_currentHash));
    }

    function getTotalEvidenceCount() public view returns (uint256) {
        return evidenceIds.length;
    }
}
