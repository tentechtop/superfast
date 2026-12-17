// SPDX-License-Identifier: MIT
pragma solidity 0.8.37;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

// Multi-contract integration workloads, not production protocols or Uniswap/Aave forks.
contract FixtureToken is ERC20 {
    address public immutable owner = msg.sender;
    constructor(string memory name) ERC20(name, name) {}
    function mint(address to, uint256 amount) external { require(msg.sender == owner, "owner"); _mint(to, amount); }
}
contract AdversarialToken is FixtureToken {
    uint8 public mode;
    address public target;
    bytes public payload;
    bool public attempted;
    bool public reentered;
    constructor() FixtureToken("CALLBACK") {}
    function configure(uint8 mode_, address target_, bytes calldata payload_) external {
        require(msg.sender == owner, "owner"); mode = mode_; target = target_; payload = payload_; attempted = false; reentered = false;
    }
    function invoke(address target_, bytes calldata data) external {
        require(msg.sender == owner, "owner"); (bool ok,) = target_.call(data); require(ok, "invoke");
    }
    function _callback() private returns (bool) {
        if (mode == 2 && !attempted) { attempted = true; (reentered,) = target.call(payload); }
        require(mode != 3, "token reverted after write"); return mode != 1;
    }
    function transfer(address to, uint256 amount) public override returns (bool) { super.transfer(to, amount); return _callback(); }
    function transferFrom(address from, address to, uint256 amount) public override returns (bool) { super.transferFrom(from, to, amount); return _callback(); }
}
interface IFlash { function flashCallback(uint256 amount, uint256 fee, bytes calldata data) external; }

contract AMMPair is ERC20 {
    FixtureToken public immutable token0;
    FixtureToken public immutable token1;
    uint256 public reserve0;
    uint256 public reserve1;
    bool private entered;
    modifier lock() { require(!entered, "reentry"); entered = true; _; entered = false; }
    constructor(address a, address b) ERC20("LP", "LP") { require(a != b, "tokens"); token0 = FixtureToken(a); token1 = FixtureToken(b); }
    function _sync() private { reserve0 = token0.balanceOf(address(this)); reserve1 = token1.balanceOf(address(this)); }
    function add(uint256 a, uint256 b, uint256 minimum) external lock returns (uint256 shares) {
        uint256 supply = totalSupply();
        shares = supply == 0 ? Math.sqrt(a * b) : Math.min(a * supply / reserve0, b * supply / reserve1);
        require(shares > 0 && shares >= minimum, "liquidity");
        require(token0.transferFrom(msg.sender, address(this), a) && token1.transferFrom(msg.sender, address(this), b));
        _mint(msg.sender, shares); _sync();
    }
    function remove(uint256 shares, uint256 min0, uint256 min1) external lock returns (uint256 a, uint256 b) {
        a = shares * reserve0 / totalSupply(); b = shares * reserve1 / totalSupply();
        require(a >= min0 && b >= min1, "slippage"); _burn(msg.sender, shares);
        require(token0.transfer(msg.sender, a) && token1.transfer(msg.sender, b)); _sync();
    }
    function swap(address input, uint256 amount, uint256 minimum, address to) external lock returns (uint256 output) {
        bool zero = input == address(token0); require(zero || input == address(token1), "token");
        (uint256 rIn, uint256 rOut) = zero ? (reserve0, reserve1) : (reserve1, reserve0);
        output = amount * 997 * rOut / (rIn * 1000 + amount * 997);
        require(output > 0 && output >= minimum, "slippage");
        require(FixtureToken(input).transferFrom(msg.sender, address(this), amount));
        require((zero ? token1 : token0).transfer(to, output));
        uint256 oldK = reserve0 * reserve1; _sync(); require(reserve0 * reserve1 >= oldK, "invariant");
    }
    function flash(uint256 amount, bytes calldata data) external lock {
        uint256 beforeBalance = token0.balanceOf(address(this));
        uint256 fee = (amount * 3 + 999) / 1000;
        require(token0.transfer(msg.sender, amount)); IFlash(msg.sender).flashCallback(amount, fee, data);
        require(token0.balanceOf(address(this)) >= beforeBalance + fee, "unpaid"); _sync();
    }
}
contract AMMRouter {
    function route(address first, address second, address input, address middle, uint256 amount, uint256 minimum, uint256 deadline) external returns (uint256 output) {
        require(block.timestamp <= deadline, "expired");
        require(FixtureToken(input).transferFrom(msg.sender, address(this), amount));
        require(FixtureToken(input).approve(first, amount));
        uint256 intermediate = AMMPair(first).swap(input, amount, 0, address(this));
        require(FixtureToken(middle).approve(second, intermediate));
        output = AMMPair(second).swap(middle, intermediate, minimum, msg.sender);
    }
}
contract FlashBorrower is IFlash {
    AMMPair public immutable pair;
    bool public reentered;
    constructor(address pair_) { pair = AMMPair(pair_); }
    function borrow(uint256 amount, uint8 mode) external { pair.flash(amount, abi.encode(mode)); }
    function flashCallback(uint256 amount, uint256 fee, bytes calldata data) external {
        require(msg.sender == address(pair), "pair");
        uint8 mode = abi.decode(data, (uint8));
        if (mode == 2) (reentered,) = address(pair).call(abi.encodeCall(pair.flash, (1, "")));
        require(pair.token0().transfer(address(pair), amount + (mode == 1 ? 0 : fee)));
    }
}

contract PriceOracle {
    address public immutable owner = msg.sender;
    uint256 public price;
    uint256 public updated;
    constructor(uint256 initial) { set(initial); }
    function set(uint256 next) public { require(msg.sender == owner && next > 0, "oracle"); price = next; updated = block.timestamp; }
    function read() external view returns (uint256) { require(block.timestamp <= updated + 3600, "stale"); return price; }
}
contract LendingMarket {
    FixtureToken public immutable collateralToken;
    FixtureToken public immutable asset;
    PriceOracle public immutable oracle;
    uint256 public index = 1e18;
    uint256 public lastAccrual = block.timestamp;
    uint256 public totalDebtShares;
    uint256 public totalDeposits;
    mapping(address => uint256) public deposits;
    mapping(address => uint256) public collateral;
    mapping(address => uint256) public debtShares;
    bool private entered;
    modifier lock() { require(!entered, "reentry"); entered = true; _; entered = false; }
    constructor(address c, address a, address o) { collateralToken = FixtureToken(c); asset = FixtureToken(a); oracle = PriceOracle(o); }
    function accrue() public { index += index * (block.timestamp - lastAccrual) / 100000; lastAccrual = block.timestamp; }
    function debt(address who) public view returns (uint256) { return Math.ceilDiv(debtShares[who] * index, 1e18); }
    function _healthy(address who, uint256 limit) private view returns (bool) { return debt(who) <= collateral[who] * oracle.read() * limit / 1e18 / 100; }
    function supply(uint256 amount) external lock { require(amount > 0); deposits[msg.sender] += amount; totalDeposits += amount; require(asset.transferFrom(msg.sender, address(this), amount)); }
    function withdraw(uint256 amount) external lock { deposits[msg.sender] -= amount; totalDeposits -= amount; require(asset.transfer(msg.sender, amount)); }
    function depositCollateral(uint256 amount) external lock { collateral[msg.sender] += amount; require(collateralToken.transferFrom(msg.sender, address(this), amount)); }
    function withdrawCollateral(uint256 amount) external lock { accrue(); collateral[msg.sender] -= amount; require(_healthy(msg.sender, 75), "health"); require(collateralToken.transfer(msg.sender, amount)); }
    function borrow(uint256 amount) external lock {
        accrue(); uint256 shares = Math.ceilDiv(amount * 1e18, index); require(shares > 0);
        debtShares[msg.sender] += shares; totalDebtShares += shares; require(_healthy(msg.sender, 75), "health");
        require(asset.transfer(msg.sender, amount));
    }
    function repay(address who, uint256 amount) external lock returns (uint256 paid) {
        accrue(); uint256 shares = amount >= debt(who) ? debtShares[who] : amount * 1e18 / index;
        require(shares > 0, "dust"); paid = Math.ceilDiv(shares * index, 1e18);
        debtShares[who] -= shares; totalDebtShares -= shares; require(asset.transferFrom(msg.sender, address(this), paid));
    }
    function liquidate(address who, uint256 amount) external lock returns (uint256 seized) {
        accrue(); require(!_healthy(who, 80), "healthy"); require(amount <= debt(who) / 2, "close factor");
        uint256 shares = amount * 1e18 / index; require(shares > 0, "dust");
        uint256 paid = Math.ceilDiv(shares * index, 1e18); seized = paid * 105 * 1e18 / oracle.read() / 100;
        collateral[who] -= seized; debtShares[who] -= shares; totalDebtShares -= shares;
        require(asset.transferFrom(msg.sender, address(this), paid)); require(collateralToken.transfer(msg.sender, seized));
    }
}
