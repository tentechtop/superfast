package keyidentity

import "math/big"

// This bounded, variable-time public-data checker is a draft profile, not a
// signing implementation or a production cryptographic provider. Curve formulas
// and decoding follow RFC 8032 5.1.3/5.1.4. Prime-order membership is an explicit
// additional project candidate: canonical encoding and [L]P=identity; public
// keys must also be nonidentity. Every invocation has a fixed 253-bit scalar.
func edPrime() *big.Int {
	return new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), 255), big.NewInt(19))
}
func edOrder() *big.Int {
	x, _ := new(big.Int).SetString("27742317777372353535851937790883648493", 10)
	return x.Add(x, new(big.Int).Lsh(big.NewInt(1), 252))
}
func littleInteger(b []byte) *big.Int {
	r := make([]byte, len(b))
	for i := range b {
		r[len(b)-1-i] = b[i]
	}
	return new(big.Int).SetBytes(r)
}

type edPoint struct{ x, y *big.Int }

func strictEdPoint(b []byte, allowIdentity bool) error {
	if len(b) != 32 {
		return reject("POINT_LENGTH")
	}
	p := edPrime()
	d := new(big.Int).Mod(new(big.Int).Mul(big.NewInt(-121665), new(big.Int).ModInverse(big.NewInt(121666), p)), p)
	yBytes := append([]byte(nil), b...)
	sign := yBytes[31] >> 7
	yBytes[31] &= 127
	y := littleInteger(yBytes)
	if y.Cmp(p) >= 0 {
		return reject("POINT_CANONICAL")
	}
	y2 := new(big.Int).Mod(new(big.Int).Mul(y, y), p)
	u := new(big.Int).Sub(y2, big.NewInt(1))
	v := new(big.Int).Add(new(big.Int).Mul(d, y2), big.NewInt(1))
	inv := new(big.Int).ModInverse(v, p)
	if inv == nil {
		return reject("POINT_CURVE")
	}
	x2 := new(big.Int).Mod(new(big.Int).Mul(u, inv), p)
	x := new(big.Int).Exp(x2, new(big.Int).Rsh(new(big.Int).Add(p, big.NewInt(3)), 3), p)
	if new(big.Int).Mod(new(big.Int).Mul(x, x), p).Cmp(x2) != 0 {
		i := new(big.Int).Exp(big.NewInt(2), new(big.Int).Rsh(new(big.Int).Sub(p, big.NewInt(1)), 2), p)
		x.Mod(x.Mul(x, i), p)
	}
	if new(big.Int).Mod(new(big.Int).Mul(x, x), p).Cmp(x2) != 0 {
		return reject("POINT_CURVE")
	}
	if x.Sign() == 0 && sign != 0 {
		return reject("POINT_CANONICAL")
	}
	if x.Bit(0) != uint(sign) {
		x.Sub(p, x)
	}
	q := edPoint{x, y}
	identity := func(a edPoint) bool { return a.x.Sign() == 0 && a.y.Cmp(big.NewInt(1)) == 0 }
	if identity(q) && !allowIdentity {
		return reject("POINT_IDENTITY")
	}
	// Affine complete Edwards addition is intentionally simple for independent
	// review; only public, fixed-width data enters these variable-time operations.
	add := func(a, b edPoint) edPoint {
		xx := new(big.Int).Mul(a.x, b.x)
		yy := new(big.Int).Mul(a.y, b.y)
		t := new(big.Int).Mod(new(big.Int).Mul(new(big.Int).Mul(xx, yy), d), p)
		nx := new(big.Int).Add(new(big.Int).Mul(a.x, b.y), new(big.Int).Mul(a.y, b.x))
		ny := new(big.Int).Add(yy, xx)
		dx := new(big.Int).ModInverse(new(big.Int).Add(big.NewInt(1), t), p)
		dy := new(big.Int).ModInverse(new(big.Int).Sub(big.NewInt(1), t), p)
		// For correctly decoded points these denominators are nonzero: RFC 8032
		// complete Edwards formulas. No caller controls the field modulus or d.
		return edPoint{new(big.Int).Mod(new(big.Int).Mul(nx, dx), p), new(big.Int).Mod(new(big.Int).Mul(ny, dy), p)}
	}
	sum := edPoint{big.NewInt(0), big.NewInt(1)}
	l := edOrder()
	for i := 0; i < l.BitLen(); i++ {
		if l.Bit(i) == 1 {
			sum = add(sum, q)
		}
		q = add(q, q)
	}
	if !identity(sum) {
		return reject("POINT_SUBGROUP")
	}
	return nil
}
