package vm

func testAddress(seed byte) Address {
	var address Address
	for index := range address {
		address[index] = seed + byte(index)
	}
	return address
}
