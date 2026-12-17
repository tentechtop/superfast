// SPDX-License-Identifier: MIT
pragma solidity 0.8.37;
error TemplateRejected();

abstract contract Owned {
    address public owner;
    address public pendingOwner;
    bool public paused;
    bool private entered;
    constructor(address owner_) { require(owner_ != address(0), TemplateRejected()); owner = owner_; }
    modifier onlyOwner() { require(msg.sender == owner, TemplateRejected()); _; }
    modifier nonReentrant() { require(!entered, TemplateRejected()); entered = true; _; entered = false; }
    function transferOwnership(address next) external onlyOwner { require(next != address(0), TemplateRejected()); pendingOwner = next; }
    function acceptOwnership() external { require(msg.sender == pendingOwner, TemplateRejected()); owner = msg.sender; pendingOwner = address(0); }
    function setPaused(bool value) external onlyOwner { paused = value; }
    function _pay(address payable recipient, uint256 amount) internal { (bool ok,) = recipient.call{value: amount}(""); require(ok, TemplateRejected()); }
}

contract SuperfastFactory {
    address public immutable owner = msg.sender;
    struct Deployment { address deployed; address creator; bytes32 kind; bytes32 codeHash; }
    Deployment[] private deployed;
    bool private entered;
    event Deployed(address indexed creator, address indexed deployed, bytes32 indexed kind, bytes32 codeHash);
    function deploymentCount() external view returns (uint256) { return deployed.length; }
    function deploymentAt(uint256 index) external view returns (Deployment memory) { return deployed[index]; }
    function deploy(bytes memory code) external payable returns (address) { return _deploy(bytes32(0), code, address(0)); }
    function deployTemplate(bytes32 kind, bytes memory code) external payable returns (address) { return _deploy(kind, code, address(0)); }
    function deployTemplateAt(bytes32 kind, bytes memory code, address expected) external payable returns (address) { require(expected != address(0), TemplateRejected()); return _deploy(kind, code, expected); }
    function _deploy(bytes32 kind, bytes memory code, address expected) private returns (address child) {
        require(msg.sender == owner && !entered && code.length > 0 && code.length <= 49152, TemplateRejected());
        entered = true;
        assembly ("memory-safe") { child := create(callvalue(), add(code, 32), mload(code)) }
        require(child != address(0) && (expected == address(0) || child == expected), TemplateRejected());
        bytes32 hash = keccak256(code);
        deployed.push(Deployment(child, msg.sender, kind, hash));
        emit Deployed(msg.sender, child, kind, hash);
        entered = false;
    }
}

contract SuperfastToken is Owned {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public immutable cap;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    event Transfer(address indexed from, address indexed to, uint256 amount);
    event Approval(address indexed holder, address indexed spender, uint256 amount);
    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 cap_, uint256 initial, address owner_) Owned(owner_) {
        require(bytes(name_).length > 0 && bytes(name_).length <= 96 && bytes(symbol_).length > 0 && bytes(symbol_).length <= 16 && decimals_ <= 18 && cap_ > 0, TemplateRejected());
        name = name_; symbol = symbol_; decimals = decimals_; cap = cap_;
        if (initial != 0) _mint(owner_, initial);
    }
    function _before(address, address) internal view virtual { require(!paused, TemplateRejected()); }
    function _mint(address to, uint256 amount) internal { require(to != address(0) && amount > 0 && amount <= cap - totalSupply, TemplateRejected()); _before(address(0), to); totalSupply += amount; balanceOf[to] += amount; emit Transfer(address(0), to, amount); }
    function mint(address to, uint256 amount) external virtual onlyOwner { _mint(to, amount); }
    function burn(uint256 amount) external { _before(msg.sender, address(0)); require(amount > 0 && balanceOf[msg.sender] >= amount, TemplateRejected()); balanceOf[msg.sender] -= amount; totalSupply -= amount; emit Transfer(msg.sender, address(0), amount); }
    function approve(address spender, uint256 amount) external returns (bool) { require(spender != address(0), TemplateRejected()); allowance[msg.sender][spender] = amount; emit Approval(msg.sender, spender, amount); return true; }
    function _move(address from, address to, uint256 amount) internal { require(to != address(0) && balanceOf[from] >= amount, TemplateRejected()); balanceOf[from] -= amount; balanceOf[to] += amount; emit Transfer(from, to, amount); }
    function _transfer(address from, address to, uint256 amount) internal { _before(from, to); _move(from, to, amount); }
    function transfer(address to, uint256 amount) external returns (bool) { _transfer(msg.sender, to, amount); return true; }
    function transferFrom(address from, address to, uint256 amount) external returns (bool) { uint256 approved = allowance[from][msg.sender]; require(approved >= amount, TemplateRejected()); if (approved != type(uint256).max) allowance[from][msg.sender] = approved - amount; _transfer(from, to, amount); return true; }
}

contract SuperfastNFT is Owned {
    string public name;
    string public symbol;
    uint256 public immutable cap;
    uint256 public mintedCount;
    uint256 public totalSupply;
    mapping(uint256 => address) private holders;
    mapping(uint256 => bool) public everMinted;
    mapping(address => uint256) public balanceOf;
    mapping(uint256 => address) public getApproved;
    mapping(address => mapping(address => bool)) public isApprovedForAll;
    mapping(uint256 => string) private uris;
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed holder, address indexed spender, uint256 indexed tokenId);
    event ApprovalForAll(address indexed holder, address indexed operator, bool approved);
    constructor(string memory name_, string memory symbol_, uint256 cap_, address owner_) Owned(owner_) { require(bytes(name_).length > 0 && bytes(name_).length <= 31 && bytes(symbol_).length > 0 && bytes(symbol_).length <= 16 && cap_ > 0, TemplateRejected()); name = name_; symbol = symbol_; cap = cap_; }
    function ownerOf(uint256 id) public view returns (address) { address result = holders[id]; require(result != address(0), TemplateRejected()); return result; }
    function tokenURI(uint256 id) external view returns (string memory) { ownerOf(id); return uris[id]; }
    function _before(address, address) internal view virtual { require(!paused, TemplateRejected()); }
    function mint(address to, uint256 id, string calldata uri) external onlyOwner { require(to != address(0) && !everMinted[id] && mintedCount < cap && bytes(uri).length <= 512, TemplateRejected()); _before(address(0), to); everMinted[id] = true; mintedCount++; totalSupply++; holders[id] = to; balanceOf[to]++; uris[id] = uri; emit Transfer(address(0), to, id); }
    function approve(address spender, uint256 id) external { address holder = ownerOf(id); require(msg.sender == holder || isApprovedForAll[holder][msg.sender], TemplateRejected()); getApproved[id] = spender; emit Approval(holder, spender, id); }
    function setApprovalForAll(address operator, bool approved) external { require(operator != msg.sender, TemplateRejected()); isApprovedForAll[msg.sender][operator] = approved; emit ApprovalForAll(msg.sender, operator, approved); }
    function _authorized(uint256 id) internal view returns (bool) { address holder = ownerOf(id); return msg.sender == holder || msg.sender == getApproved[id] || isApprovedForAll[holder][msg.sender]; }
    function _moveNFT(address from, address to, uint256 id) internal { require(to != address(0) && ownerOf(id) == from, TemplateRejected()); delete getApproved[id]; holders[id] = to; balanceOf[from]--; balanceOf[to]++; emit Transfer(from, to, id); }
    function transferFrom(address from, address to, uint256 id) public { require(_authorized(id), TemplateRejected()); _before(from, to); _moveNFT(from, to, id); }
    function safeTransferFrom(address from, address to, uint256 id) external { transferFrom(from, to, id); if (to.code.length != 0) { (bool ok, bytes memory data) = to.call(abi.encodeWithSignature("onERC721Received(address,address,uint256,bytes)", msg.sender, from, id, bytes(""))); require(ok && data.length >= 32 && abi.decode(data, (bytes4)) == 0x150b7a02, TemplateRejected()); } }
    function burn(uint256 id) external { require(_authorized(id), TemplateRejected()); address holder = ownerOf(id); _before(holder, address(0)); delete holders[id]; delete getApproved[id]; delete uris[id]; balanceOf[holder]--; totalSupply--; emit Transfer(holder, address(0), id); }
}

contract SuperfastFundraiser is Owned {
    string public name;
    address payable public immutable beneficiary;
    uint256 public immutable goal;
    uint64 public immutable deadline;
    bool public immutable donation;
    uint256 public totalRaised;
    bool public cancelled;
    bool public withdrawn;
    mapping(address => uint256) public contributions;
    event Contributed(address indexed contributor, uint256 amount);
    event Released(address indexed recipient, uint256 amount);
    constructor(string memory name_, address payable beneficiary_, uint256 goal_, uint64 deadline_, bool donation_, address owner_) Owned(owner_) { require(beneficiary_ != address(0) && bytes(name_).length > 0 && bytes(name_).length <= 96, TemplateRejected()); require(donation_ || (goal_ > 0 && deadline_ > block.timestamp), TemplateRejected()); name = name_; beneficiary = beneficiary_; goal = goal_; deadline = deadline_; donation = donation_; }
    function contribute() external payable nonReentrant { require(!paused && !cancelled && !withdrawn && msg.value > 0 && (donation || block.timestamp < deadline), TemplateRejected()); totalRaised += msg.value; emit Contributed(msg.sender, msg.value); if (donation) { _pay(beneficiary, msg.value); emit Released(beneficiary, msg.value); } else contributions[msg.sender] += msg.value; }
    function cancel() external onlyOwner { require(!withdrawn, TemplateRejected()); cancelled = true; }
    function withdraw() external nonReentrant { require(!donation && !cancelled && !withdrawn && block.timestamp >= deadline && totalRaised >= goal, TemplateRejected()); withdrawn = true; uint256 amount = address(this).balance; _pay(beneficiary, amount); emit Released(beneficiary, amount); }
    function refund() external nonReentrant { require(!donation && !withdrawn && (cancelled || (block.timestamp >= deadline && totalRaised < goal)), TemplateRejected()); uint256 amount = contributions[msg.sender]; require(amount != 0, TemplateRejected()); contributions[msg.sender] = 0; _pay(payable(msg.sender), amount); emit Released(msg.sender, amount); }
}

contract SuperfastStablecoin is SuperfastToken {
    uint256 public declaredReserve;
    uint256 public redemptionCount;
    mapping(bytes32 => bool) public usedReferences;
    struct Redemption { address holder; uint256 amount; uint8 status; }
    mapping(uint256 => Redemption) public redemptions;
    event RedemptionRequested(uint256 indexed id, address indexed holder, uint256 amount, bytes32 referenceId);
    event RedemptionSettled(uint256 indexed id, bool approved);
    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 cap_, address owner_) SuperfastToken(name_, symbol_, decimals_, cap_, 0, owner_) {}
    function setDeclaredReserve(uint256 amount) external onlyOwner { require(amount >= totalSupply, TemplateRejected()); declaredReserve = amount; }
    function mint(address to, uint256 amount) external override onlyOwner { require(amount <= declaredReserve - totalSupply, TemplateRejected()); _mint(to, amount); }
    function issue(address to, uint256 amount, bytes32 referenceId) external onlyOwner { require(referenceId != bytes32(0) && !usedReferences[referenceId] && amount <= declaredReserve - totalSupply, TemplateRejected()); usedReferences[referenceId] = true; _mint(to, amount); }
    function requestRedemption(uint256 amount, bytes32 referenceId) external returns (uint256 id) { require(amount > 0 && referenceId != bytes32(0) && !usedReferences[referenceId], TemplateRejected()); usedReferences[referenceId] = true; _transfer(msg.sender, address(this), amount); id = redemptionCount++; redemptions[id] = Redemption(msg.sender, amount, 1); emit RedemptionRequested(id, msg.sender, amount, referenceId); }
    function settleRedemption(uint256 id, bool approved) external onlyOwner { Redemption storage request = redemptions[id]; require(request.status == 1, TemplateRejected()); request.status = approved ? 2 : 3; if (approved) { balanceOf[address(this)] -= request.amount; totalSupply -= request.amount; emit Transfer(address(this), address(0), request.amount); } else _move(address(this), request.holder, request.amount); emit RedemptionSettled(id, approved); }
    function cancelRedemption(uint256 id) external { Redemption storage request = redemptions[id]; require(request.status == 1 && request.holder == msg.sender, TemplateRejected()); request.status = 3; _move(address(this), msg.sender, request.amount); emit RedemptionSettled(id, false); }
}

contract SuperfastRWAShare is SuperfastToken {
    bytes32 public immutable documentHash;
    mapping(address => bool) public approvedAccounts;
    mapping(address => bool) public frozenAccounts;
    mapping(address => bytes32) public identityHashes;
    constructor(string memory name_, string memory symbol_, uint256 cap_, bytes32 documentHash_, address owner_) SuperfastToken(name_, symbol_, 0, cap_, 0, owner_) { require(documentHash_ != bytes32(0), TemplateRejected()); documentHash = documentHash_; approvedAccounts[owner_] = true; }
    function setAccount(address account, bool approved, bool frozen, bytes32 identityHash) external onlyOwner { require(account != address(0) && (!approved || identityHash != bytes32(0)), TemplateRejected()); approvedAccounts[account] = approved; frozenAccounts[account] = frozen; identityHashes[account] = identityHash; }
    function _before(address from, address to) internal view override { require(!paused && (from == address(0) || (approvedAccounts[from] && !frozenAccounts[from])) && (to == address(0) || (approvedAccounts[to] && !frozenAccounts[to])), TemplateRejected()); }
    function forceTransfer(address from, address to, uint256 amount) external onlyOwner { require(approvedAccounts[to] && !frozenAccounts[to], TemplateRejected()); _move(from, to, amount); }
}

contract SuperfastRWANFT is SuperfastNFT {
    bytes32 public immutable documentHash;
    mapping(address => bool) public approvedAccounts;
    mapping(address => bool) public frozenAccounts;
    mapping(address => bytes32) public identityHashes;
    constructor(string memory name_, string memory symbol_, uint256 cap_, bytes32 documentHash_, address owner_) SuperfastNFT(name_, symbol_, cap_, owner_) { require(documentHash_ != bytes32(0), TemplateRejected()); documentHash = documentHash_; approvedAccounts[owner_] = true; }
    function setAccount(address account, bool approved, bool frozen, bytes32 identityHash) external onlyOwner { require(account != address(0) && (!approved || identityHash != bytes32(0)), TemplateRejected()); approvedAccounts[account] = approved; frozenAccounts[account] = frozen; identityHashes[account] = identityHash; }
    function _before(address from, address to) internal view override { require(!paused && (from == address(0) || (approvedAccounts[from] && !frozenAccounts[from])) && (to == address(0) || (approvedAccounts[to] && !frozenAccounts[to])), TemplateRejected()); }
    function forceTransfer(address from, address to, uint256 id) external onlyOwner { require(approvedAccounts[to] && !frozenAccounts[to], TemplateRejected()); _moveNFT(from, to, id); }
}

contract SuperfastRewardToken is SuperfastToken {
    address public immutable grantAuthority;
    uint256 public immutable signinAmount;
    uint256 public immutable videoAmount;
    uint256 public rewarded;
    struct Grant { uint256 amount; uint64 expires; }
    mapping(bytes32 => Grant) public grants;
    mapping(bytes32 => bool) public claimed;
    event Granted(address indexed recipient, uint64 indexed day, uint8 action, uint64 expires);
    event RewardClaimed(address indexed recipient, uint64 indexed day, uint8 action, uint256 amount);
    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 cap_, uint256 signin_, uint256 video_, address grantAuthority_, address owner_) SuperfastToken(name_, symbol_, decimals_, cap_, 0, owner_) { require(grantAuthority_ != address(0) && signin_ > 0 && video_ > 0, TemplateRejected()); grantAuthority = grantAuthority_; signinAmount = signin_; videoAmount = video_; }
    function rewardKey(address recipient, uint64 day, uint8 action) public view returns (bytes32) { return keccak256(abi.encode(block.chainid, address(this), recipient, day, action)); }
    function grant(address recipient, uint64 day, uint8 action, uint64 expires) external { require(msg.sender == grantAuthority || msg.sender == owner, TemplateRejected()); require(recipient != address(0) && (action == 1 || action == 2) && expires >= block.timestamp && day >= block.timestamp / 1 days, TemplateRejected()); bytes32 key = rewardKey(recipient, day, action); require(!claimed[key], TemplateRejected()); grants[key] = Grant(action == 1 ? signinAmount : videoAmount, expires); emit Granted(recipient, day, action, expires); }
    function claim(uint64 day, uint8 action) external { require(day == block.timestamp / 1 days, TemplateRejected()); bytes32 key = rewardKey(msg.sender, day, action); Grant memory authorized = grants[key]; require(!claimed[key] && authorized.amount > 0 && block.timestamp <= authorized.expires && authorized.amount <= cap - rewarded, TemplateRejected()); claimed[key] = true; delete grants[key]; rewarded += authorized.amount; _mint(msg.sender, authorized.amount); emit RewardClaimed(msg.sender, day, action, authorized.amount); }
    function mint(address, uint256) external pure override { revert TemplateRejected(); }
}

interface IERC20Template { function transfer(address, uint256) external returns (bool); function transferFrom(address, address, uint256) external returns (bool); function balanceOf(address) external view returns (uint256); }

contract SuperfastMarket is Owned {
    struct Order { address token; address seller; address buyer; uint256 amount; uint256 totalWei; uint8 status; }
    uint256 public orderCount;
    mapping(uint256 => Order) public orders;
    event OrderCreated(uint256 indexed id, address indexed seller, address indexed token, uint256 amount, uint256 totalWei);
    event OrderClosed(uint256 indexed id, address indexed buyer, uint8 status);
    constructor(address owner_) Owned(owner_) {}
    function createOrder(address token, uint256 amount, uint256 totalWei) external nonReentrant returns (uint256 id) { require(!paused && token.code.length > 0 && amount > 0 && totalWei > 0, TemplateRejected()); IERC20Template asset = IERC20Template(token); uint256 beforeBalance = asset.balanceOf(address(this)); require(asset.transferFrom(msg.sender, address(this), amount) && asset.balanceOf(address(this)) == beforeBalance + amount, TemplateRejected()); id = orderCount++; orders[id] = Order(token, msg.sender, address(0), amount, totalWei, 1); emit OrderCreated(id, msg.sender, token, amount, totalWei); }
    function buy(uint256 id) external payable nonReentrant { Order storage order = orders[id]; require(!paused && order.status == 1 && msg.sender != order.seller && msg.value == order.totalWei, TemplateRejected()); order.status = 2; order.buyer = msg.sender; require(IERC20Template(order.token).transfer(msg.sender, order.amount), TemplateRejected()); _pay(payable(order.seller), msg.value); emit OrderClosed(id, msg.sender, 2); }
    function cancel(uint256 id) external nonReentrant { Order storage order = orders[id]; require(order.status == 1 && msg.sender == order.seller, TemplateRejected()); order.status = 3; require(IERC20Template(order.token).transfer(msg.sender, order.amount), TemplateRejected()); emit OrderClosed(id, address(0), 3); }
}

contract SuperfastNativeAirdrop is Owned {
    bytes32 public constant LEAF_DOMAIN = keccak256("superfast.native.airdrop.leaf.v1");
    bytes32 public immutable merkleRoot;
    bytes32 public immutable campaignId;
    uint256 public immutable budget;
    uint64 public immutable expiry;
    uint256 public totalClaimed;
    mapping(uint256 => uint256) public claimedBitmap;
    event Claimed(uint256 indexed index, address indexed recipient, uint256 amount);
    constructor(bytes32 root_, bytes32 campaign_, uint256 budget_, uint64 expiry_, address owner_) payable Owned(owner_) { require(root_ != bytes32(0) && campaign_ != bytes32(0) && budget_ > 0 && msg.value == budget_ && expiry_ > block.timestamp, TemplateRejected()); merkleRoot = root_; campaignId = campaign_; budget = budget_; expiry = expiry_; }
    function isClaimed(uint256 index) public view returns (bool) { return claimedBitmap[index >> 8] & (uint256(1) << (index & 255)) != 0; }
    function leafHash(uint256 index, address recipient, uint256 amount) public view returns (bytes32) { return keccak256(bytes.concat(keccak256(abi.encode(LEAF_DOMAIN, block.chainid, address(this), campaignId, index, recipient, amount, expiry)))); }
    function claim(uint256 index, address payable recipient, uint256 amount, bytes32[] calldata proof) external nonReentrant { require(!paused && block.timestamp <= expiry && msg.sender == recipient && amount > 0 && !isClaimed(index) && amount <= budget - totalClaimed && proof.length <= 64, TemplateRejected()); bytes32 hash = leafHash(index, recipient, amount); for (uint256 i; i < proof.length; i++) hash = hash < proof[i] ? keccak256(abi.encodePacked(hash, proof[i])) : keccak256(abi.encodePacked(proof[i], hash)); require(hash == merkleRoot, TemplateRejected()); claimedBitmap[index >> 8] |= uint256(1) << (index & 255); totalClaimed += amount; _pay(recipient, amount); emit Claimed(index, recipient, amount); }
    function recoverExpired(address payable recipient) external onlyOwner nonReentrant { require(block.timestamp > expiry && recipient != address(0), TemplateRejected()); _pay(recipient, address(this).balance); }
}

contract SuperfastNativeVesting {
    address payable public immutable beneficiary;
    uint64 public immutable start;
    uint64 public immutable cliff;
    uint64 public immutable duration;
    uint256 public immutable allocation;
    uint256 public released;
    bool private entered;
    event Released(address indexed beneficiary, uint256 amount);
    constructor(address payable beneficiary_, uint64 start_, uint64 cliff_, uint64 duration_) payable { require(beneficiary_ != address(0) && duration_ > 0 && msg.value > 0, TemplateRejected()); require(uint256(start_) + cliff_ + duration_ <= type(uint64).max, TemplateRejected()); beneficiary = beneficiary_; start = start_; cliff = cliff_; duration = duration_; allocation = msg.value; }
    function vestedAmount(uint64 timestamp) public view returns (uint256) { uint256 releaseStart = uint256(start) + cliff; if (timestamp <= releaseStart) return 0; uint256 elapsed = timestamp - releaseStart; if (elapsed >= duration) return allocation; return allocation * elapsed / duration; }
    function releasable() public view returns (uint256) { return vestedAmount(uint64(block.timestamp)) - released; }
    function release() external { require(!entered, TemplateRejected()); entered = true; uint256 amount = releasable(); require(amount > 0, TemplateRejected()); released += amount; (bool ok,) = beneficiary.call{value: amount}(""); require(ok, TemplateRejected()); emit Released(beneficiary, amount); entered = false; }
}
