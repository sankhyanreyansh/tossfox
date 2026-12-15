// Loopback-only test fixture. Never deploy this alongside the Worker.
package main

import (
	"fmt"
	"github.com/pion/turn/v4"
	"log"
	"net"
	"os"
	"strconv"
	"sync/atomic"
	"time"
)

// Simulate latency and deterministic packet loss only on test relay egress.
type link struct {
	net.PacketConn
	delay     time.Duration
	dropEvery uint64
	sent      atomic.Uint64
	pending   chan delivery
}
type delivery struct {
	data []byte
	peer net.Addr
	due  time.Time
}

func (l *link) WriteTo(p []byte, addr net.Addr) (int, error) {
	if l.dropEvery > 0 && l.sent.Add(1)%l.dropEvery == 0 {
		return len(p), nil
	}
	l.pending <- delivery{append([]byte(nil), p...), addr, time.Now().Add(l.delay)}
	return len(p), nil
}
func (l *link) run() {
	for item := range l.pending {
		time.Sleep(time.Until(item.due))
		l.PacketConn.WriteTo(item.data, item.peer)
	}
}
func main() {
	password := os.Getenv("TEST_PASSWORD")
	if password == "" {
		log.Fatal("missing TEST_PASSWORD")
	}
	conn, err := net.ListenPacket("udp4", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	delay, _ := strconv.Atoi(os.Getenv("DELAY_MS"))
	loss, _ := strconv.ParseUint(os.Getenv("DROP_EVERY"), 10, 64)
	if delay > 0 || loss > 0 {
		l := &link{PacketConn: conn, delay: time.Duration(delay) * time.Millisecond, dropEvery: loss, pending: make(chan delivery, 8192)}
		go l.run()
		conn = l
	}
	realm := "local.test"
	s, err := turn.NewServer(turn.ServerConfig{
		Realm: realm,
		AuthHandler: func(user, domain string, addr net.Addr) ([]byte, bool) {
			return turn.GenerateAuthKey(user, realm, password), user == "test" && domain == realm
		},
		PacketConnConfigs: []turn.PacketConnConfig{{
			PacketConn: conn, RelayAddressGenerator: &turn.RelayAddressGeneratorStatic{RelayAddress: net.ParseIP("127.0.0.1"), Address: "127.0.0.1"},
			PermissionHandler: func(addr net.Addr, peer net.IP) bool { return peer.IsLoopback() },
		}},
	})
	if err != nil {
		log.Fatal(err)
	}
	defer s.Close()
	fmt.Println(conn.LocalAddr())
	select {}
}
